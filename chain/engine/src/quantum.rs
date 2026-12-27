//! ML-DSA-44 signatures (FIPS 204), the type SIMD-0759 proposes for Solana. See docs/QUANTUM.md.
use {
    crate::chain::{hex, sha, H},
    solana_ml_dsa::ml_dsa_44::{Signature, VerifyingKey},
    solana_signature::Signature as OldSignature,
};

pub const KEY: usize = 1312;
pub const SIGNATURE: usize = 2420;

/// Did the owner of this key sign the message, as this address? The address is the context, so a signature is never good for another one
pub fn verify(key: &[u8], signature: &[u8], address: &H, message: &[u8]) -> bool {
    let (Ok(key), Ok(signature)) = (VerifyingKey::<false>::ref_from_bytes(key), Signature::ref_from_bytes(signature)) else {
        return false;
    };
    key.verify_with_context(message, address, signature).is_ok()
}
/// how the address of somebody who never had an old key ends
const END: &[u8; 3] = b"-pq";
/// Their address. The ending says that no old signature is ever good for it: without it, half of these addresses would also be
/// public keys of the old type, and breaking those is what quantum computers may do one day
pub fn address(key: &[u8]) -> H {
    let mut h = sha(&[b"fork key", key]);
    h[29..].copy_from_slice(END);
    h
}
/// Does this key belong to the address? Either the address is made from it, or the old key of the address signed for it
pub fn belongs(address_: &H, certificate: &[u8], key: &[u8]) -> bool {
    if address_.ends_with(END) {
        return certificate.iter().all(|b| *b == 0) && address(key) == *address_;
    }
    let words = format!("fork: my new key is {}", hex(&sha(&[key])));
    OldSignature::try_from(certificate).is_ok_and(|s| s.verify(address_, words.as_bytes()))
}
