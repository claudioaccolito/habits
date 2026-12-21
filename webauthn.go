package main

import (
	"bytes"
	"crypto"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/x509"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
)

// WebAuthn (passkeys) relying-party verification using only the Go standard
// library. Attestation is "none": we trust the authenticator chosen by the
// already-authenticated owner, and verify everything else (origin, RP ID,
// challenge, user presence, signatures, counters).

const (
	coseAlgES256 = -7
	coseAlgEdDSA = -8
	coseAlgRS256 = -257

	flagUP = 0x01 // user present
	flagUV = 0x04 // user verified
	flagAT = 0x40 // attested credential data included
)

var b64url = base64.RawURLEncoding

type authData struct {
	RPIDHash  []byte
	Flags     byte
	SignCount uint32
	CredID    []byte
	COSEKey   map[any]any
}

func parseAuthData(b []byte) (*authData, error) {
	if len(b) < 37 {
		return nil, errors.New("authenticator data too short")
	}
	ad := &authData{
		RPIDHash:  b[:32],
		Flags:     b[32],
		SignCount: binary.BigEndian.Uint32(b[33:37]),
	}
	if ad.Flags&flagAT == 0 {
		return ad, nil
	}
	rest := b[37:]
	if len(rest) < 18 {
		return nil, errors.New("attested credential data too short")
	}
	idLen := int(binary.BigEndian.Uint16(rest[16:18]))
	rest = rest[18:]
	if idLen == 0 || idLen > 1023 || len(rest) < idLen {
		return nil, errors.New("invalid credential id")
	}
	ad.CredID = append([]byte(nil), rest[:idLen]...)
	key, _, err := decodeCBOR(rest[idLen:])
	if err != nil {
		return nil, fmt.Errorf("invalid credential public key: %w", err)
	}
	m, ok := key.(map[any]any)
	if !ok {
		return nil, errors.New("credential public key is not a map")
	}
	ad.COSEKey = m
	return ad, nil
}

func coseInt(m map[any]any, k int64) (int64, bool) {
	v, ok := m[k].(int64)
	return v, ok
}

func coseBytes(m map[any]any, k int64) []byte {
	v, _ := m[k].([]byte)
	return v
}

// parseCOSEKey converts a COSE_Key into a Go public key.
func parseCOSEKey(m map[any]any) (crypto.PublicKey, int64, error) {
	kty, _ := coseInt(m, 1)
	alg, _ := coseInt(m, 3)
	switch {
	case kty == 2 && alg == coseAlgES256:
		crv, _ := coseInt(m, -1)
		x, y := coseBytes(m, -2), coseBytes(m, -3)
		if crv != 1 || len(x) != 32 || len(y) != 32 {
			return nil, 0, errors.New("unsupported EC2 key")
		}
		raw := append(append([]byte{4}, x...), y...)
		if _, err := ecdh.P256().NewPublicKey(raw); err != nil { // validates the point
			return nil, 0, errors.New("invalid EC point")
		}
		return &ecdsa.PublicKey{Curve: elliptic.P256(), X: new(big.Int).SetBytes(x), Y: new(big.Int).SetBytes(y)}, alg, nil
	case kty == 3 && alg == coseAlgRS256:
		n, e := coseBytes(m, -1), coseBytes(m, -2)
		if len(n) < 256 || len(e) == 0 || len(e) > 4 {
			return nil, 0, errors.New("unsupported RSA key")
		}
		eInt := 0
		for _, c := range e {
			eInt = eInt<<8 | int(c)
		}
		return &rsa.PublicKey{N: new(big.Int).SetBytes(n), E: eInt}, alg, nil
	case kty == 1 && alg == coseAlgEdDSA:
		crv, _ := coseInt(m, -1)
		x := coseBytes(m, -2)
		if crv != 6 || len(x) != ed25519.PublicKeySize {
			return nil, 0, errors.New("unsupported OKP key")
		}
		return ed25519.PublicKey(x), alg, nil
	}
	return nil, 0, fmt.Errorf("unsupported key type %d / alg %d", kty, alg)
}

type clientData struct {
	Type      string `json:"type"`
	Challenge string `json:"challenge"`
	Origin    string `json:"origin"`
}

func verifyClientData(raw []byte, wantType, wantChallenge string, origins []string) error {
	var cd clientData
	if err := json.Unmarshal(raw, &cd); err != nil {
		return errors.New("invalid client data")
	}
	if cd.Type != wantType {
		return errors.New("unexpected ceremony type")
	}
	if subtle.ConstantTimeCompare([]byte(cd.Challenge), []byte(wantChallenge)) != 1 {
		return errors.New("challenge mismatch")
	}
	for _, o := range origins {
		if cd.Origin == o {
			return nil
		}
	}
	return fmt.Errorf("origin %q is not allowed (set HABITS_ORIGIN)", cd.Origin)
}

func checkRPAndFlags(ad *authData, rpID string) error {
	want := sha256.Sum256([]byte(rpID))
	if !bytes.Equal(ad.RPIDHash, want[:]) {
		return errors.New("RP ID mismatch")
	}
	if ad.Flags&flagUP == 0 {
		return errors.New("user not present")
	}
	return nil
}

type registrationResult struct {
	CredID    []byte
	PublicKey []byte // PKIX / SPKI DER
	Alg       int64
	SignCount uint32
}

func verifyRegistration(attestationObject, clientDataJSON []byte, challenge string, origins []string, rpID string) (*registrationResult, error) {
	if err := verifyClientData(clientDataJSON, "webauthn.create", challenge, origins); err != nil {
		return nil, err
	}
	obj, _, err := decodeCBOR(attestationObject)
	if err != nil {
		return nil, errors.New("invalid attestation object")
	}
	m, ok := obj.(map[any]any)
	if !ok {
		return nil, errors.New("invalid attestation object")
	}
	raw, _ := m["authData"].([]byte)
	ad, err := parseAuthData(raw)
	if err != nil {
		return nil, err
	}
	if err := checkRPAndFlags(ad, rpID); err != nil {
		return nil, err
	}
	if ad.COSEKey == nil {
		return nil, errors.New("no credential in attestation")
	}
	pub, alg, err := parseCOSEKey(ad.COSEKey)
	if err != nil {
		return nil, err
	}
	spki, err := x509.MarshalPKIXPublicKey(pub)
	if err != nil {
		return nil, err
	}
	return &registrationResult{CredID: ad.CredID, PublicKey: spki, Alg: alg, SignCount: ad.SignCount}, nil
}

// verifyAssertion checks a login assertion and returns the new signature counter.
func verifyAssertion(spki []byte, alg int64, storedCount uint32, authenticatorData, clientDataJSON, signature []byte, challenge string, origins []string, rpID string) (uint32, error) {
	if err := verifyClientData(clientDataJSON, "webauthn.get", challenge, origins); err != nil {
		return 0, err
	}
	ad, err := parseAuthData(authenticatorData)
	if err != nil {
		return 0, err
	}
	if err := checkRPAndFlags(ad, rpID); err != nil {
		return 0, err
	}
	cdHash := sha256.Sum256(clientDataJSON)
	signed := append(append([]byte(nil), authenticatorData...), cdHash[:]...)
	pub, err := x509.ParsePKIXPublicKey(spki)
	if err != nil {
		return 0, err
	}
	ok := false
	switch k := pub.(type) {
	case *ecdsa.PublicKey:
		if alg == coseAlgES256 {
			h := sha256.Sum256(signed)
			ok = ecdsa.VerifyASN1(k, h[:], signature)
		}
	case *rsa.PublicKey:
		if alg == coseAlgRS256 {
			h := sha256.Sum256(signed)
			ok = rsa.VerifyPKCS1v15(k, crypto.SHA256, h[:], signature) == nil
		}
	case ed25519.PublicKey:
		if alg == coseAlgEdDSA {
			ok = ed25519.Verify(k, signed, signature)
		}
	}
	if !ok {
		return 0, errors.New("invalid signature")
	}
	// Counters: if either side is non-zero, the counter must strictly grow;
	// otherwise the authenticator may have been cloned.
	if (ad.SignCount != 0 || storedCount != 0) && ad.SignCount <= storedCount {
		return 0, errors.New("signature counter did not increase: possible cloned authenticator")
	}
	return ad.SignCount, nil
}
