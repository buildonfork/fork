/* fork_witness: runs the actions of a Fork block in Firedancer.

   This file is ours (Apache 2.0). It is compiled inside the unchanged
   source of Firedancer (chain/Dockerfile names the release). Everything that
   loads a program or runs an instruction is Firedancer's own code: its
   conformance harness prepares the accounts
   (fd_solfuzz_pb_instr_ctx_create) and its runtime runs the instruction
   (fd_execute_instr). We only hand over the input and give back what
   came out, in full and not as a hash.

   Talks over stdin and stdout. Every message: u32 length, then the body.
   All numbers are little endian.

     'P' fingerprint[32] program...                    keeps a program
     'B' slot u64, time i64, apps u8,
         app:    program[32] state[32] fingerprint[32] loader u8 (2 or 3)
                 signer_writable u8, units u64, signer_lamports u64,
                 state_lamports u64, size u32, data[size]
         actions u16,
         action: app u8, signer[32], size u16, data[size]

   Answers 'P', or 'B' with one row per action and the state of every app
   after the last one:
     action: result i32, custom u32, kind i32, error i32, units u64,
             kept u8, size u16, logs[size] (tag, length, line)
     app:    size u32, data[size] */

#define _GNU_SOURCE
#include "fd_solfuzz_private.h"
#include "fd_instr_harness.h"
#include "../fd_executor.h"
#include "../fd_runtime.h"
#include "../fd_system_ids.h"
#include "../program/fd_bpf_loader_program.h"
#include "../../log_collector/fd_log_collector.h"
#include "../../accdb/fd_accdb_shmem.h"
#include "../../accdb/fd_accdb_cache.h"
#include "fork_features.h"

#include <errno.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <unistd.h>

#define APPS_MAX    (72UL)
#define PROGRAMS_MAX (256UL)
#define IN_MAX      (64UL<<20)

struct program { uchar print[32]; pb_bytes_array_t * elf; pb_bytes_array_t * data; };
struct app {
  uchar  program[32]; uchar state[32]; struct program * p;
  uchar  loader; uchar signer_writable;
  ulong  units; ulong signer_lamports; ulong state_lamports;
  pb_bytes_array_t * data;
};

static struct program programs[ PROGRAMS_MAX ];
static ulong          program_cnt = 0UL;
static uchar *        in;
static uchar *        out;
static ulong          out_sz;

static int
read_all( uchar * p, ulong n ) {
  while( n ) {
    long r = read( 0, p, n );
    if( r<0L && errno==EINTR ) continue;
    if( r<=0L ) return 0;
    p += r; n -= (ulong)r;
  }
  return 1;
}

static void
write_all( uchar const * p, ulong n ) {
  while( n ) {
    long r = write( 1, p, n );
    if( r<0L && errno==EINTR ) continue;
    if( r<=0L ) exit( 3 );
    p += r; n -= (ulong)r;
  }
}

static void
put( void const * p, ulong n ) {
  FD_TEST( out_sz+n<=IN_MAX );
  if( n ) memcpy( out+out_sz, p, n );
  out_sz += n;
}
#define PUT( T, v ) do { T _v = (T)(v); put( &_v, sizeof(T) ); } while(0)

static uchar const *
get( uchar const ** at, uchar const * end, ulong n ) {
  FD_TEST( (ulong)(end-*at)>=n );
  uchar const * p = *at; *at += n; return p;
}
#define GET( T ) FD_LOAD( T, get( &at, end, sizeof(T) ) )

static pb_bytes_array_t *
bytes( void const * p, ulong n ) {
  pb_bytes_array_t * a = malloc( PB_BYTES_ARRAY_T_ALLOCSIZE( n )+8UL );
  FD_TEST( a );
  a->size = (pb_size_t)n;
  if( n && p ) memcpy( a->bytes, p, n );
  return a;
}

static struct program *
find( uchar const * print ) {
  for( ulong i=0UL; i<program_cnt; i++ ) if( !memcmp( programs[ i ].print, print, 32UL ) ) return &programs[ i ];
  return NULL;
}

static void
account( fd_exec_test_acct_state_t * a, void const * address, void const * owner, ulong lamports, int executable, pb_bytes_array_t * data ) {
  memset( a, 0, sizeof(*a) );
  memcpy( a->address, address, 32UL );
  memcpy( a->owner, owner, 32UL );
  a->lamports        = lamports;
  a->executable      = !!executable;
  a->which_data_repr = FD_EXEC_TEST_ACCT_STATE_DATA_TAG;
  a->data_repr.data  = data;
}

static void
keep_program( uchar const * at, uchar const * end ) {
  uchar const * print = get( &at, end, 32UL );
  if( find( print ) ) return;
  FD_TEST( program_cnt<PROGRAMS_MAX );
  struct program * p = &programs[ program_cnt++ ];
  ulong sz = (ulong)(end-at);
  memcpy( p->print, print, 32UL );
  p->elf = bytes( at, sz );
  /* the same program the way the upgradeable loader keeps it: state 3,
     slot 0, nobody may change it, then the file */
  p->data = bytes( NULL, PROGRAMDATA_METADATA_SIZE+sz );
  memset( p->data->bytes, 0, PROGRAMDATA_METADATA_SIZE );
  p->data->bytes[ 0 ] = FD_BPF_STATE_PROGRAM_DATA;
  memcpy( p->data->bytes+PROGRAMDATA_METADATA_SIZE, at, sz );
}

static void
run_action( fd_solfuzz_runner_t * runner,
            struct app *          a,
            uchar const *         signer,
            uchar const *         data,
            ulong                 data_sz,
            pb_bytes_array_t *    clock,
            pb_bytes_array_t *    schedule,
            pb_bytes_array_t *    rent ) {
  static uchar const zero[ 32 ] = {0};
  uchar where[ 32 ]; for( ulong i=0UL; i<32UL; i++ ) where[ i ] = (uchar)~a->program[ i ];

  pb_bytes_array_t * none = bytes( NULL, 0UL );
  pb_bytes_array_t * head = bytes( NULL, 36UL );
  memset( head->bytes, 0, 36UL ); head->bytes[ 0 ] = FD_BPF_STATE_PROGRAM; memcpy( head->bytes+4, where, 32UL );
  pb_bytes_array_t * input = bytes( data, data_sz );

  fd_exec_test_acct_state_t acc[ 7 ];
  account( &acc[ 0 ], signer,     zero,       a->signer_lamports, 0, none );
  account( &acc[ 1 ], a->state,   a->program, a->state_lamports,  0, a->data );
  if( a->loader==3 ) account( &acc[ 2 ], a->program, fd_solana_bpf_loader_upgradeable_program_id.key, 1UL, 1, head );
  else               account( &acc[ 2 ], a->program, fd_solana_bpf_loader_program_id.key,             1UL, 1, a->p->elf );
  account( &acc[ 3 ], fd_sysvar_clock_id.key,          fd_sysvar_owner_id.key, 1UL, 0, clock );
  account( &acc[ 4 ], fd_sysvar_epoch_schedule_id.key, fd_sysvar_owner_id.key, 1UL, 0, schedule );
  account( &acc[ 5 ], fd_sysvar_rent_id.key,           fd_sysvar_owner_id.key, 1UL, 0, rent );
  account( &acc[ 6 ], where, fd_solana_bpf_loader_upgradeable_program_id.key, 1UL, 0, a->p->data );

  fd_exec_test_instr_acct_t use[ 2 ] = {
    { .index = 0U, .is_writable = !!a->signer_writable, .is_signer = 1 },
    { .index = 1U, .is_writable = 1,                    .is_signer = 0 }
  };

  fd_exec_test_instr_context_t ctx_in[ 1 ]; memset( ctx_in, 0, sizeof(ctx_in) );
  memcpy( ctx_in->program_id, a->program, 32UL );
  ctx_in->accounts_count          = a->loader==3 ? 7U : 6U;
  ctx_in->accounts                = acc;
  ctx_in->instr_accounts_count    = 2U;
  ctx_in->instr_accounts          = use;
  ctx_in->data                    = input;
  ctx_in->cu_avail                = a->units;
  ctx_in->has_features            = 1;
  ulong features[ FORK_FEATURE_CNT ]; ulong feature_cnt = 0UL;
  for( ulong i=0UL; i<FORK_FEATURE_CNT; i++ ) if( a->loader==3 || fork_features[ i ]!=FORK_FEATURE_DEPLETE ) features[ feature_cnt++ ] = fork_features[ i ];
  ctx_in->features.features_count = (pb_size_t)feature_cnt;
  ctx_in->features.features       = features;

  fd_spad_push( runner->spad );
  fd_exec_instr_ctx_t ctx[ 1 ];
  fd_solfuzz_pb_instr_ctx_create( runner, ctx, ctx_in );
  /* the harness leaves the log lines out. We want them: they are in the
     fingerprint of a Fork block */
  ctx->runtime->log.enable_log_collector = 1;
  fd_log_collector_t * log = ctx->runtime->log.log_collector;
  fd_log_collector_init( log, 1 );

  int result = fd_execute_instr( ctx->runtime, runner->bank, ctx->txn_in, ctx->txn_out, (fd_instr_info_t *)ctx->instr );

  fd_acc_t const * s = ctx->txn_out->accounts.account[ 0 ];
  fd_acc_t const * d = ctx->txn_out->accounts.account[ 1 ];
  fd_acc_t const * c = ctx->txn_out->accounts.account[ 2 ];
  int kept = s->lamports==acc[ 0 ].lamports && !s->data_len && !s->executable && !memcmp( s->owner, zero, 32UL )
          && d->lamports==acc[ 1 ].lamports && d->data_len==a->data->size && !d->executable && !memcmp( d->owner, a->program, 32UL )
          && c->lamports==1UL && c->executable && c->data_len==acc[ 2 ].data_repr.data->size;

  PUT( int,   -result );
  PUT( uint,  result==FD_EXECUTOR_INSTR_ERR_CUSTOM_ERR ? ctx->txn_out->err.custom_err : 0U );
  PUT( int,   ctx->txn_out->err.exec_err_kind );
  PUT( int,   ctx->txn_out->err.exec_err );
  PUT( ulong, a->units - ctx->txn_out->details.compute_budget.compute_meter );
  PUT( uchar, kept );
  PUT( ushort, log->buf_sz );
  put( log->buf, log->buf_sz );

  /* an action that failed, or did something an app may not do, changes nothing */
  if( !result && kept ) memcpy( a->data->bytes, d->data, a->data->size );

  fd_solfuzz_pb_instr_ctx_destroy( runner, ctx );
  fd_spad_pop( runner->spad );
  free( none ); free( head ); free( input );
}

static void
run_block( fd_solfuzz_runner_t * runner, uchar const * at, uchar const * end ) {
  static struct app apps[ APPS_MAX ];
  ulong slot = GET( ulong ); long now = GET( long );

  pb_bytes_array_t * clock = bytes( NULL, 40UL );
  memset( clock->bytes, 0, 40UL ); memcpy( clock->bytes, &slot, 8UL ); memcpy( clock->bytes+32, &now, 8UL );
  /* the defaults of Solana. No app can read these two */
  pb_bytes_array_t * schedule = bytes( NULL, 33UL );
  { ulong x[ 2 ] = { 432000UL, 432000UL }; memset( schedule->bytes, 0, 33UL ); memcpy( schedule->bytes, x, 16UL ); }
  pb_bytes_array_t * rent = bytes( NULL, 17UL );
  { ulong l = 3480UL; double y = 2.0; memcpy( rent->bytes, &l, 8UL ); memcpy( rent->bytes+8, &y, 8UL ); rent->bytes[ 16 ] = 50; }

  ulong app_cnt = GET( uchar ); FD_TEST( app_cnt<=APPS_MAX );
  for( ulong i=0UL; i<app_cnt; i++ ) {
    struct app * a = &apps[ i ];
    memcpy( a->program, get( &at, end, 32UL ), 32UL );
    memcpy( a->state,   get( &at, end, 32UL ), 32UL );
    a->p = find( get( &at, end, 32UL ) ); FD_TEST( a->p );
    a->loader = GET( uchar ); FD_TEST( a->loader==2 || a->loader==3 );
    a->signer_writable = GET( uchar );
    a->units = GET( ulong ); a->signer_lamports = GET( ulong ); a->state_lamports = GET( ulong );
    ulong sz = GET( uint );
    a->data = bytes( get( &at, end, sz ), sz );
  }
  ulong action_cnt = GET( ushort );
  for( ulong i=0UL; i<action_cnt; i++ ) {
    ulong which = GET( uchar ); FD_TEST( which<app_cnt );
    uchar const * signer = get( &at, end, 32UL );
    ulong sz = GET( ushort );
    run_action( runner, &apps[ which ], signer, get( &at, end, sz ), sz, clock, schedule, rent );
  }
  for( ulong i=0UL; i<app_cnt; i++ ) { PUT( uint, apps[ i ].data->size ); put( apps[ i ].data->bytes, apps[ i ].data->size ); free( apps[ i ].data ); }
  free( clock ); free( schedule ); free( rent );
}

/* Some hosts (containers in a sandbox) do not say how their memory is
   laid out, and then Firedancer refuses to boot. It is only asked for to
   place memory near a cpu. There, and only there, we answer: one node.
   The linker puts these three in front of the real ones (--wrap). */
ulong __real_fd_numa_node_cnt( void );
ulong __real_fd_numa_cpu_cnt ( void );
ulong __real_fd_numa_node_idx( ulong cpu_idx );
ulong __wrap_fd_numa_node_cnt( void );
ulong __wrap_fd_numa_cpu_cnt ( void );
ulong __wrap_fd_numa_node_idx( ulong cpu_idx );

static int   hidden( void ) { return !!access( "/sys/devices/system/node", R_OK ); }
ulong __wrap_fd_numa_node_cnt( void          ) { return hidden() ? 1UL : __real_fd_numa_node_cnt(); }
ulong __wrap_fd_numa_cpu_cnt ( void          ) { return hidden() ? fd_ulong_max( (ulong)sysconf( _SC_NPROCESSORS_CONF ), 1UL ) : __real_fd_numa_cpu_cnt(); }
ulong __wrap_fd_numa_node_idx( ulong cpu_idx ) { return hidden() ? 0UL : __real_fd_numa_node_idx( cpu_idx ); }

/* The harness makes room for a whole Solana: 12 GB for accounts, and
   1 GB at a time for the ones that do not fit. An action of ours has six
   small accounts. These two pass on smaller numbers, all of them ones
   that Firedancer itself allows (its minimum without bundles). */
#define SMALL_PARTITION_CNT (64UL)
#define SMALL_PARTITION_SZ  (16UL<<20)
static ulong
small_cache( void ) {
  ulong sum = 0UL;
  for( ulong c=0UL; c<FD_ACCDB_CACHE_CLASS_CNT; c++ ) sum += fd_accdb_cache_slot_sz[ c ];
  return sum*fd_accdb_cache_min_reserved( 0 ) + (1UL<<20);
}
ulong  __real_fd_accdb_shmem_footprint( ulong, ulong, ulong, ulong, ulong, ulong, ulong, ulong );
ulong  __wrap_fd_accdb_shmem_footprint( ulong, ulong, ulong, ulong, ulong, ulong, ulong, ulong );
void * __real_fd_accdb_shmem_new( void *, ulong, ulong, ulong, ulong, ulong, ulong, ulong, int, ulong, ulong, ulong );
void * __wrap_fd_accdb_shmem_new( void *, ulong, ulong, ulong, ulong, ulong, ulong, ulong, int, ulong, ulong, ulong );
ulong
__wrap_fd_accdb_shmem_footprint( ulong accounts, ulong slots, ulong writes, ulong partition_cnt, ulong cache, ulong reserved, ulong joiners, ulong incremental ) {
  (void)partition_cnt; (void)cache; (void)reserved;
  return __real_fd_accdb_shmem_footprint( accounts, slots, writes, SMALL_PARTITION_CNT, small_cache(), fd_accdb_cache_min_reserved( 0 ), joiners, incremental );
}
void *
__wrap_fd_accdb_shmem_new( void * mem, ulong accounts, ulong slots, ulong writes, ulong partition_cnt, ulong partition_sz, ulong cache, ulong reserved, int bundle, ulong seed, ulong joiners, ulong incremental ) {
  (void)partition_cnt; (void)partition_sz; (void)cache; (void)reserved; (void)bundle;
  return __real_fd_accdb_shmem_new( mem, accounts, slots, writes, SMALL_PARTITION_CNT, SMALL_PARTITION_SZ, small_cache(), fd_accdb_cache_min_reserved( 0 ), 0, seed, joiners, incremental );
}

/* What is left is still 6 GB of addresses, of which a small part is
   used. A small host says no to that, unless it hears that the memory is
   only taken when it is touched (MAP_NORESERVE). */
int __wrap_fd_shmem_private_map_rand( ulong size, ulong align, int mode, void * mem );
int
__wrap_fd_shmem_private_map_rand( ulong size, ulong align, int mode, void * mem ) {
  int     prot = mode==FD_SHMEM_JOIN_MODE_READ_ONLY ? PROT_READ : PROT_READ|PROT_WRITE;
  uchar * p    = mmap( NULL, size+align, prot, MAP_PRIVATE|MAP_ANONYMOUS|MAP_NORESERVE, -1, 0 );
  if( p==MAP_FAILED ) return errno;
  uchar * q = (uchar *)fd_ulong_align_up( (ulong)p, align );
  if( q>p     ) munmap( p, (ulong)(q-p) );
  if( q<p+align ) munmap( q+size, (ulong)(p+align-q) );
  *(void **)mem = q;
  return 0;
}

int
main( int argc, char ** argv ) {
  if( !getenv( "FD_LOG_PATH" ) ) setenv( "FD_LOG_PATH", "", 1 );
  fd_boot( &argc, &argv );
  ulong footprint = 6UL<<30;
  ulong part_max  = fd_wksp_part_max_est( footprint, 64UL<<10 );
  ulong data_max  = fd_wksp_data_max_est( footprint, part_max );
  fd_wksp_t * wksp = fd_wksp_demand_paged_new( "fork", 42U, part_max, data_max );
  FD_TEST( wksp );
  /* small pages: a big one costs 2 MB for every byte we touch */
  madvise( wksp, footprint, MADV_NOHUGEPAGE );
  fd_solfuzz_runner_options_t options = { .enable_vm_tracing = 0 };
  fd_solfuzz_runner_t * runner = fd_solfuzz_runner_new( wksp, 3UL, &options );
  FD_TEST( runner );
  in = malloc( IN_MAX ); out = malloc( IN_MAX ); FD_TEST( in && out );

  for(;;) {
    uint n;
    if( !read_all( (uchar *)&n, 4UL ) ) break;
    FD_TEST( n>=1U && n<=IN_MAX );
    if( !read_all( in, n ) ) break;
    out_sz = 4UL; PUT( uchar, in[ 0 ] );
    if(      in[ 0 ]=='P' ) keep_program( in+1, in+n );
    else if( in[ 0 ]=='B' ) run_block( runner, in+1, in+n );
    else FD_LOG_ERR(( "unknown message" ));
    uint sz = (uint)( out_sz-4UL ); memcpy( out, &sz, 4UL );
    write_all( out, out_sz );
  }
  return 0;
}
