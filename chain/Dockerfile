# Two parts. First the second engine: fork_witness, for Linux, out of the official source of Firedancer, one fixed release.
# Its code is not changed: one file of ours is put next to its test harness, and a few lines in the list of what to build.
# Only this part:  docker build --target firedancer .   (then /out in it). See docs/FIREDANCER.md
FROM ubuntu:24.04 AS firedancer
RUN apt-get update && apt-get install -y --no-install-recommends build-essential git ca-certificates python3 && rm -rf /var/lib/apt/lists/*
ENV RELEASE=v26.11.5 COMMIT=7494543f23f9ec307441fddc3eb5d98a00fd1366
RUN git clone -q --depth 1 --branch $RELEASE https://github.com/firedancer-io/firedancer.git /fd && test "$(git -C /fd rev-parse HEAD)" = "$COMMIT"
WORKDIR /fd
# its own test harness first: everything we need, and it stays the same when our file changes
RUN make MACHINE=linux_gcc_x86_64 BUILDDIR1=fork -j"$(nproc)" test_sol_compat > /tmp/log 2>&1 || { tail -30 /tmp/log; exit 1; }
COPY firedancer/fork_witness.c firedancer/fork_features.h src/flamenco/runtime/tests/
RUN for f in fd_numa_node_cnt fd_numa_cpu_cnt fd_numa_node_idx fd_shmem_private_map_rand fd_accdb_shmem_footprint fd_accdb_shmem_new; do echo "-Xlinker --wrap=$f"; done > fork.ld && printf '\nifdef FD_HAS_HOSTED\n$(call make-unit-test,fork_witness,fork_witness,fd_flamenco_test fd_discof fd_choreo fd_flamenco fd_disco fd_reedsol fd_tango fd_ballet fd_util_test fd_util,@fork.ld)\nendif\n' >> src/flamenco/runtime/tests/Local.mk
RUN make MACHINE=linux_gcc_x86_64 BUILDDIR1=fork -j"$(nproc)" fork_witness > /tmp/log 2>&1 || { grep -nE "error|Error|undefined" /tmp/log | head -40; tail -30 /tmp/log; exit 1; }
RUN mkdir /out && cp build/fork/unit-test/fork_witness /out/ && strip /out/fork_witness && cp LICENSE NOTICE /out/ && ls -la /out && ldd /out/fork_witness && sha256sum /out/fork_witness

# Then the chain server. Node 24 is the first one that can make ML-DSA signatures
FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6
COPY --from=firedancer /out /firedancer
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/data TRUST_PROXY=1 RUN_AS=1000
WORKDIR /app
COPY package.json server.mjs signer.mjs engine.wasm ./
COPY lib ./lib
COPY l2 ./l2
COPY apps/built ./apps/built
COPY tools/build.mjs ./tools/build.mjs
COPY builds/out ./builds/out
RUN mkdir -p /data && chown 1000:1000 /data
# A volume can belong to root when it is attached. The server becomes user 1000 before it opens a port.
CMD ["node", "server.mjs"]
