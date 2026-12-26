package main

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
)

// ---- a tiny CBOR encoder, test-only ----

func cborHead(major byte, n uint64) []byte {
	switch {
	case n < 24:
		return []byte{major<<5 | byte(n)}
	case n < 256:
		return []byte{major<<5 | 24, byte(n)}
	case n < 65536:
		b := []byte{major<<5 | 25, 0, 0}
		binary.BigEndian.PutUint16(b[1:], uint16(n))
		return b
	default:
		b := []byte{major<<5 | 26, 0, 0, 0, 0}
		binary.BigEndian.PutUint32(b[1:], uint32(n))
		return b
	}
}

func cborEnc(v any) []byte {
	switch x := v.(type) {
	case int:
		if x >= 0 {
			return cborHead(0, uint64(x))
		}
		return cborHead(1, uint64(-1-x))
	case []byte:
		return append(cborHead(2, uint64(len(x))), x...)
	case string:
		return append(cborHead(3, uint64(len(x))), x...)
	case [][2]any: // ordered map
		out := cborHead(5, uint64(len(x)))
		for _, kv := range x {
			out = append(out, cborEnc(kv[0])...)
			out = append(out, cborEnc(kv[1])...)
		}
		return out
	}
	panic("unsupported")
}

func TestCBORDecode(t *testing.T) {
	in := cborEnc([][2]any{{1, 2}, {3, -7}, {-1, []byte{1, 2, 3}}, {"fmt", "none"}})
	v, n, err := decodeCBOR(in)
	if err != nil || n != len(in) {
		t.Fatalf("decode: %v n=%d", err, n)
	}
	m := v.(map[any]any)
	if m[int64(1)] != int64(2) || m[int64(3)] != int64(-7) || m["fmt"] != "none" || !bytes.Equal(m[int64(-1)].([]byte), []byte{1, 2, 3}) {
		t.Fatalf("unexpected %#v", m)
	}
	// Truncated and hostile inputs must fail, never panic.
	for _, bad := range [][]byte{{0x5f}, {0x9b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff}, in[:len(in)-2], {0xa1}} {
		if _, _, err := decodeCBOR(bad); err == nil {
			t.Fatalf("expected error for %x", bad)
		}
	}
}

// ---- WebAuthn round trip with a software authenticator ----

type softAuthn struct {
	rpID    string
	origin  string
	credID  []byte
	ec      *ecdsa.PrivateKey
	ed      ed25519.PrivateKey
	counter uint32
}

func (s *softAuthn) coseKey() []byte {
	if s.ed != nil {
		return cborEnc([][2]any{{1, 1}, {3, -8}, {-1, 6}, {-2, []byte(s.ed.Public().(ed25519.PublicKey))}})
	}
	x := s.ec.PublicKey.X.FillBytes(make([]byte, 32))
	y := s.ec.PublicKey.Y.FillBytes(make([]byte, 32))
	return cborEnc([][2]any{{1, 2}, {3, -7}, {-1, 1}, {-2, x}, {-3, y}})
}

func (s *softAuthn) authData(withCred bool) []byte {
	h := sha256.Sum256([]byte(s.rpID))
	flags := byte(flagUP | flagUV)
	if withCred {
		flags |= flagAT
	}
	b := append([]byte{}, h[:]...)
	b = append(b, flags)
	b = binary.BigEndian.AppendUint32(b, s.counter)
	if withCred {
		b = append(b, make([]byte, 16)...)
		b = binary.BigEndian.AppendUint16(b, uint16(len(s.credID)))
		b = append(b, s.credID...)
		b = append(b, s.coseKey()...)
	}
	return b
}

func clientDataFor(typ, challenge, origin string) []byte {
	b, _ := json.Marshal(map[string]any{"type": typ, "challenge": challenge, "origin": origin})
	return b
}

func (s *softAuthn) register(challenge string) (att, cd []byte) {
	cd = clientDataFor("webauthn.create", challenge, s.origin)
	att = cborEnc([][2]any{{"fmt", "none"}, {"attStmt", [][2]any{}}, {"authData", s.authData(true)}})
	return
}

func (s *softAuthn) sign(challenge string) (ad, cd, sig []byte) {
	s.counter++
	ad = s.authData(false)
	cd = clientDataFor("webauthn.get", challenge, s.origin)
	h := sha256.Sum256(cd)
	msg := append(append([]byte{}, ad...), h[:]...)
	if s.ed != nil {
		return ad, cd, ed25519.Sign(s.ed, msg)
	}
	d := sha256.Sum256(msg)
	sig, _ = ecdsa.SignASN1(rand.Reader, s.ec, d[:])
	return
}

func TestWebAuthnRoundTrip(t *testing.T) {
	ec, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	_, ed, _ := ed25519.GenerateKey(rand.Reader)
	for name, s := range map[string]*softAuthn{
		"ES256": {rpID: "habits.lan", origin: "https://habits.lan", credID: []byte("cred-ec"), ec: ec},
		"EdDSA": {rpID: "habits.lan", origin: "https://habits.lan", credID: []byte("cred-ed"), ed: ed},
	} {
		t.Run(name, func(t *testing.T) {
			origins := []string{"https://habits.lan"}
			att, cd := s.register("chal1")
			res, err := verifyRegistration(att, cd, "chal1", origins, "habits.lan")
			if err != nil {
				t.Fatal(err)
			}
			if _, err := verifyRegistration(att, cd, "chal1", origins, "evil.lan"); err == nil {
				t.Fatal("wrong RP ID accepted")
			}
			if _, err := verifyRegistration(att, cd, "chal1", []string{"https://evil.lan"}, "habits.lan"); err == nil {
				t.Fatal("wrong origin accepted")
			}
			ad, cd2, sig := s.sign("chal2")
			n, err := verifyAssertion(res.PublicKey, res.Alg, res.SignCount, ad, cd2, sig, "chal2", origins, "habits.lan")
			if err != nil || n != s.counter {
				t.Fatalf("assertion: %v n=%d", err, n)
			}
			if _, err := verifyAssertion(res.PublicKey, res.Alg, res.SignCount, ad, cd2, sig, "other", origins, "habits.lan"); err == nil {
				t.Fatal("wrong challenge accepted")
			}
			if _, err := verifyAssertion(res.PublicKey, res.Alg, n, ad, cd2, sig, "chal2", origins, "habits.lan"); err == nil {
				t.Fatal("replayed counter accepted")
			}
			sig[len(sig)-1] ^= 1
			if _, err := verifyAssertion(res.PublicKey, res.Alg, res.SignCount, ad, cd2, sig, "chal2", origins, "habits.lan"); err == nil {
				t.Fatal("tampered signature accepted")
			}
		})
	}
}

// ---- store ----

func TestStoreApplyPersistAndImport(t *testing.T) {
	dir := t.TempDir()
	s, err := OpenStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Apply([]Op{{Op: "put", Col: "habits", ID: "h1", Doc: json.RawMessage(`{"name": "Read"}`)}}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Apply([]Op{{Op: "put", Col: "secrets", ID: "x", Doc: json.RawMessage(`{}`)}}); err == nil {
		t.Fatal("unknown collection accepted")
	}
	if _, err := s.Apply([]Op{{Op: "put", Col: "habits", ID: "../etc", Doc: json.RawMessage(`{}`)}}); err == nil {
		t.Fatal("bad id accepted")
	}
	if _, err := s.Apply([]Op{{Op: "put", Col: "habits", ID: "h2", Doc: json.RawMessage(`[1]`)}}); err == nil {
		t.Fatal("non-object accepted")
	}
	st, _ := os.Stat(filepath.Join(dir, dataFileName))
	if st.Mode().Perm() != 0o600 {
		t.Fatalf("data file perms %v", st.Mode().Perm())
	}
	s2, err := OpenStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	snap, _ := s2.Snapshot()
	if !strings.Contains(string(snap), `"h1":{"name":"Read"}`) {
		t.Fatalf("not persisted: %s", snap)
	}
	if err := s2.Replace([]byte(`{"collections":{"identities":{"i1":{"statement":"I read"}}}}`)); err != nil {
		t.Fatal(err)
	}
	snap, _ = s2.Snapshot()
	if strings.Contains(string(snap), "h1") || !strings.Contains(string(snap), "i1") {
		t.Fatalf("import did not replace: %s", snap)
	}
	entries, _ := os.ReadDir(filepath.Join(dir, backupDirName))
	var names []string
	for _, e := range entries {
		names = append(names, e.Name())
	}
	sort.Strings(names)
	if len(names) == 0 {
		t.Fatal("no backups written")
	}
}

// ---- HTTP: setup, CSRF, auth, batch ----

func newTestApp(t *testing.T) (*App, http.Handler) {
	dir := t.TempDir()
	s, _ := OpenStore(dir)
	a, _ := OpenAuth(dir, "ABCD-EFGH-JKLM")
	app := &App{cfg: Config{}, store: s, auth: a}
	mux := http.NewServeMux()
	app.routes(mux)
	return app, securityHeaders(mux)
}

func do(h http.Handler, method, path, body string, cookie *http.Cookie, csrf bool) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	if csrf {
		r.Header.Set("X-Habits", "1")
	}
	if cookie != nil {
		r.AddCookie(cookie)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestHTTPFlow(t *testing.T) {
	_, h := newTestApp(t)
	if w := do(h, "GET", "/api/state", "", nil, false); w.Code != 401 {
		t.Fatalf("state without auth: %d", w.Code)
	}
	if w := do(h, "POST", "/api/auth/setup", `{"code":"abcd efgh jklm","password":"correct horse battery"}`, nil, false); w.Code != 403 {
		t.Fatalf("setup without CSRF header: %d", w.Code)
	}
	if w := do(h, "POST", "/api/auth/setup", `{"code":"WRONG","password":"correct horse battery"}`, nil, true); w.Code != 401 {
		t.Fatalf("setup with wrong code: %d", w.Code)
	}
	if w := do(h, "POST", "/api/auth/setup", `{"code":"abcd-efgh-jklm","password":"short"}`, nil, true); w.Code != 400 {
		t.Fatalf("setup with short password: %d", w.Code)
	}
	w := do(h, "POST", "/api/auth/setup", `{"code":"abcd efgh jklm","password":"correct horse battery"}`, nil, true)
	if w.Code != 200 {
		t.Fatalf("setup: %d %s", w.Code, w.Body)
	}
	cookie := w.Result().Cookies()[0]
	if !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode {
		t.Fatal("insecure cookie")
	}
	if w := do(h, "POST", "/api/auth/setup", `{"code":"abcd efgh jklm","password":"another password!"}`, nil, true); w.Code == 200 {
		t.Fatal("setup accepted twice")
	}
	if w := do(h, "POST", "/api/batch", `{"ops":[{"op":"put","col":"habits","id":"h1","doc":{"name":"Run"}}]}`, cookie, true); w.Code != 200 {
		t.Fatalf("batch: %d %s", w.Code, w.Body)
	}
	w = do(h, "GET", "/api/state", "", cookie, false)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"Run"`) {
		t.Fatalf("state: %d %s", w.Code, w.Body)
	}
	if !strings.Contains(w.Header().Get("Content-Security-Policy"), "default-src 'self'") {
		t.Fatal("missing CSP")
	}
	if w := do(h, "POST", "/api/auth/login", `{"password":"nope"}`, nil, true); w.Code != 401 {
		t.Fatalf("bad login: %d", w.Code)
	}
	if w := do(h, "POST", "/api/auth/login", `{"password":"correct horse battery"}`, nil, true); w.Code != 200 {
		t.Fatalf("login: %d", w.Code)
	}
	r := httptest.NewRequest("POST", "/api/batch", strings.NewReader(`{"ops":[]}`))
	r.Header.Set("X-Habits", "1")
	r.Header.Set("Origin", "https://evil.example")
	r.AddCookie(cookie)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	if rec.Code != 403 {
		t.Fatalf("cross-origin accepted: %d", rec.Code)
	}
	if w := do(h, "POST", "/api/auth/logout", "", cookie, true); w.Code != 200 {
		t.Fatal("logout")
	}
	if w := do(h, "GET", "/api/state", "", cookie, false); w.Code != 401 {
		t.Fatal("session still valid after logout")
	}
}

func TestLoginRateLimit(t *testing.T) {
	_, h := newTestApp(t)
	do(h, "POST", "/api/auth/setup", `{"code":"ABCDEFGHJKLM","password":"correct horse battery"}`, nil, true)
	var last int
	for i := 0; i < 7; i++ {
		last = do(h, "POST", "/api/auth/login", `{"password":"wrong"}`, nil, true).Code
	}
	if last != 429 {
		t.Fatalf("expected rate limit, got %d", last)
	}
}

// The files in web/ are the serverless app; the server must switch it to
// server mode, or people's data would silently stay in the browser.
func TestIndexMode(t *testing.T) {
	raw, err := webFS.ReadFile("web/index.html")
	if err != nil || !strings.Contains(string(raw), `name="habits-mode" content="local"`) {
		t.Fatalf("web/index.html must default to local mode (%v)", err)
	}
	files, err := newStaticFiles()
	if err != nil {
		t.Fatal(err)
	}
	served := string(files["/index.html"].body)
	if !strings.Contains(served, `name="habits-mode" content="server"`) || strings.Contains(served, `content="local"`) {
		t.Fatal("the server must serve the app in server mode")
	}
}
