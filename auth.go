package main

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const (
	authFileName    = "auth.json"
	pbkdf2Iter      = 600_000 // OWASP 2023 recommendation for PBKDF2-HMAC-SHA256
	sessionTTL      = 30 * 24 * time.Hour
	challengeTTL    = 5 * time.Minute
	minPasswordLen  = 10
	maxPasswordLen  = 1024
	maxPasskeys     = 20
	maxSessions     = 50
	sessionCookie   = "habits_session"
	setupCodeLength = 12
)

type Credential struct {
	ID        string    `json:"id"` // base64url credential id
	Name      string    `json:"name"`
	PublicKey string    `json:"publicKey"` // base64 SPKI DER
	Alg       int64     `json:"alg"`
	SignCount uint32    `json:"signCount"`
	CreatedAt time.Time `json:"createdAt"`
	LastUsed  time.Time `json:"lastUsed,omitempty"`
}

type Session struct {
	CreatedAt time.Time `json:"createdAt"`
	LastSeen  time.Time `json:"lastSeen"`
	UserAgent string    `json:"userAgent"`
}

type authState struct {
	PasswordHash string              `json:"passwordHash,omitempty"`
	Salt         string              `json:"salt,omitempty"`
	Iter         int                 `json:"iter,omitempty"`
	UserID       string              `json:"userId"`
	Credentials  []Credential        `json:"credentials"`
	Sessions     map[string]*Session `json:"sessions"` // key: sha256(token) hex
}

type challenge struct {
	kind    string // "register" | "login"
	expires time.Time
}

// Auth manages the single owner's password, passkeys and sessions.
type Auth struct {
	mu         sync.Mutex
	path       string
	st         authState
	setupCode  string
	challenges map[string]challenge
	limiter    *loginLimiter
}

func OpenAuth(dir, presetSetupCode string) (*Auth, error) {
	a := &Auth{
		path:       filepath.Join(dir, authFileName),
		challenges: map[string]challenge{},
		limiter:    newLoginLimiter(),
	}
	b, err := os.ReadFile(a.path)
	switch {
	case errors.Is(err, os.ErrNotExist):
		a.st = authState{UserID: b64url.EncodeToString(randomBytes(16)), Sessions: map[string]*Session{}}
		if err := a.saveLocked(); err != nil {
			return nil, err
		}
	case err != nil:
		return nil, err
	default:
		if err := json.Unmarshal(b, &a.st); err != nil {
			return nil, fmt.Errorf("auth file is corrupted: %w", err)
		}
		if a.st.Sessions == nil {
			a.st.Sessions = map[string]*Session{}
		}
	}
	if !a.IsSetUp() {
		a.setupCode = presetSetupCode
		if a.setupCode == "" {
			a.setupCode = newSetupCode()
		}
	}
	return a, nil
}

func newSetupCode() string {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no look-alikes
	b := randomBytes(setupCodeLength)
	out := make([]byte, 0, setupCodeLength+2)
	for i, c := range b {
		if i > 0 && i%4 == 0 {
			out = append(out, '-')
		}
		out = append(out, alphabet[int(c)%len(alphabet)])
	}
	return string(out)
}

func randomBytes(n int) []byte {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return b
}

func (a *Auth) saveLocked() error {
	b, err := json.MarshalIndent(a.st, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(a.path, b, 0o600)
}

func (a *Auth) IsSetUp() bool { return a.st.PasswordHash != "" }

func (a *Auth) SetupCode() string { return a.setupCode }

func hashPassword(pw string, salt []byte, iter int) []byte {
	k, err := pbkdf2.Key(sha256.New, pw, salt, iter, 32)
	if err != nil {
		panic(err)
	}
	return k
}

func validatePassword(pw string) error {
	if len([]rune(pw)) < minPasswordLen {
		return fmt.Errorf("password must be at least %d characters", minPasswordLen)
	}
	if len(pw) > maxPasswordLen {
		return errors.New("password too long")
	}
	return nil
}

func (a *Auth) setPasswordLocked(pw string) error {
	if err := validatePassword(pw); err != nil {
		return err
	}
	salt := randomBytes(16)
	a.st.Salt = base64.StdEncoding.EncodeToString(salt)
	a.st.Iter = pbkdf2Iter
	a.st.PasswordHash = base64.StdEncoding.EncodeToString(hashPassword(pw, salt, pbkdf2Iter))
	return nil
}

func (a *Auth) checkPasswordLocked(pw string) bool {
	if a.st.PasswordHash == "" || len(pw) > maxPasswordLen {
		return false
	}
	salt, err1 := base64.StdEncoding.DecodeString(a.st.Salt)
	want, err2 := base64.StdEncoding.DecodeString(a.st.PasswordHash)
	if err1 != nil || err2 != nil {
		return false
	}
	return subtle.ConstantTimeCompare(hashPassword(pw, salt, a.st.Iter), want) == 1
}

// Setup sets the first password. It requires the one-time setup code printed
// in the server log, so nobody else on the network can claim the instance.
func (a *Auth) Setup(code, pw, ua string) (string, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.IsSetUp() {
		return "", errors.New("already set up")
	}
	if subtle.ConstantTimeCompare([]byte(normalizeCode(code)), []byte(normalizeCode(a.setupCode))) != 1 {
		return "", errBadCredentials
	}
	if err := a.setPasswordLocked(pw); err != nil {
		return "", err
	}
	a.setupCode = ""
	return a.newSessionLocked(ua)
}

func normalizeCode(s string) string {
	out := make([]byte, 0, len(s))
	for i := 0; i < len(s); i++ {
		c := s[i]
		if c >= 'a' && c <= 'z' {
			c -= 32
		}
		if (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') {
			out = append(out, c)
		}
	}
	return string(out)
}

var errBadCredentials = errors.New("invalid credentials")

func (a *Auth) Login(pw, ua string) (string, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if !a.checkPasswordLocked(pw) {
		return "", errBadCredentials
	}
	return a.newSessionLocked(ua)
}

func (a *Auth) ChangePassword(current, next string, keepTokenHash string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if !a.checkPasswordLocked(current) {
		return errBadCredentials
	}
	if err := a.setPasswordLocked(next); err != nil {
		return err
	}
	// Changing the password signs out every other device.
	for k := range a.st.Sessions {
		if k != keepTokenHash {
			delete(a.st.Sessions, k)
		}
	}
	return a.saveLocked()
}

func tokenHash(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}

func (a *Auth) newSessionLocked(ua string) (string, error) {
	a.pruneLocked()
	if len(a.st.Sessions) >= maxSessions {
		var oldestK string
		var oldest time.Time
		for k, s := range a.st.Sessions {
			if oldestK == "" || s.LastSeen.Before(oldest) {
				oldestK, oldest = k, s.LastSeen
			}
		}
		delete(a.st.Sessions, oldestK)
	}
	token := b64url.EncodeToString(randomBytes(32))
	now := time.Now().UTC()
	if len(ua) > 200 {
		ua = ua[:200]
	}
	a.st.Sessions[tokenHash(token)] = &Session{CreatedAt: now, LastSeen: now, UserAgent: ua}
	return token, a.saveLocked()
}

func (a *Auth) pruneLocked() {
	now := time.Now()
	for k, s := range a.st.Sessions {
		if now.Sub(s.LastSeen) > sessionTTL {
			delete(a.st.Sessions, k)
		}
	}
	for k, c := range a.challenges {
		if now.After(c.expires) {
			delete(a.challenges, k)
		}
	}
}

// Validate checks a session token and slides its expiry.
func (a *Auth) Validate(token string) (string, bool) {
	if token == "" {
		return "", false
	}
	h := tokenHash(token)
	a.mu.Lock()
	defer a.mu.Unlock()
	s, ok := a.st.Sessions[h]
	if !ok || time.Since(s.LastSeen) > sessionTTL {
		return "", false
	}
	// Persist the sliding expiry at most once an hour to limit disk writes.
	if time.Since(s.LastSeen) > time.Hour {
		s.LastSeen = time.Now().UTC()
		_ = a.saveLocked()
	}
	return h, true
}

func (a *Auth) Logout(token string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	delete(a.st.Sessions, tokenHash(token))
	_ = a.saveLocked()
}

func (a *Auth) LogoutOthers(keepHash string) int {
	a.mu.Lock()
	defer a.mu.Unlock()
	n := 0
	for k := range a.st.Sessions {
		if k != keepHash {
			delete(a.st.Sessions, k)
			n++
		}
	}
	_ = a.saveLocked()
	return n
}

func (a *Auth) SessionCount() int {
	a.mu.Lock()
	defer a.mu.Unlock()
	return len(a.st.Sessions)
}

// ---- passkeys ----

func (a *Auth) newChallenge(kind string) string {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.pruneLocked()
	if len(a.challenges) > 1000 { // cheap DoS guard
		a.challenges = map[string]challenge{}
	}
	c := b64url.EncodeToString(randomBytes(32))
	a.challenges[c] = challenge{kind: kind, expires: time.Now().Add(challengeTTL)}
	return c
}

// takeChallenge extracts the challenge from clientDataJSON and consumes it if
// it was issued by us for this kind of ceremony.
func (a *Auth) takeChallenge(clientDataJSON []byte, kind string) (string, error) {
	var cd clientData
	if err := json.Unmarshal(clientDataJSON, &cd); err != nil {
		return "", errors.New("invalid client data")
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	c, ok := a.challenges[cd.Challenge]
	if !ok || c.kind != kind || time.Now().After(c.expires) {
		return "", errors.New("challenge expired, please retry")
	}
	delete(a.challenges, cd.Challenge)
	return cd.Challenge, nil
}

func (a *Auth) PasskeyIDs() []string {
	a.mu.Lock()
	defer a.mu.Unlock()
	ids := make([]string, 0, len(a.st.Credentials))
	for _, c := range a.st.Credentials {
		ids = append(ids, c.ID)
	}
	return ids
}

func (a *Auth) Passkeys() []Credential {
	a.mu.Lock()
	defer a.mu.Unlock()
	return append([]Credential(nil), a.st.Credentials...)
}

func (a *Auth) UserID() string { return a.st.UserID }

func (a *Auth) AddPasskey(name string, r *registrationResult) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if len(a.st.Credentials) >= maxPasskeys {
		return errors.New("too many passkeys")
	}
	id := b64url.EncodeToString(r.CredID)
	for _, c := range a.st.Credentials {
		if c.ID == id {
			return errors.New("this passkey is already registered")
		}
	}
	if name == "" {
		name = "Passkey"
	}
	if len(name) > 60 {
		name = name[:60]
	}
	a.st.Credentials = append(a.st.Credentials, Credential{
		ID: id, Name: name, PublicKey: base64.StdEncoding.EncodeToString(r.PublicKey),
		Alg: r.Alg, SignCount: r.SignCount, CreatedAt: time.Now().UTC(),
	})
	return a.saveLocked()
}

func (a *Auth) RemovePasskey(id string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	for i, c := range a.st.Credentials {
		if c.ID == id {
			a.st.Credentials = append(a.st.Credentials[:i], a.st.Credentials[i+1:]...)
			_ = a.saveLocked()
			return true
		}
	}
	return false
}

// LoginPasskey verifies an assertion and opens a session.
func (a *Auth) LoginPasskey(credID string, authenticatorData, clientDataJSON, signature []byte, origins []string, rpID, ua string) (string, error) {
	ch, err := a.takeChallenge(clientDataJSON, "login")
	if err != nil {
		return "", err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	for i := range a.st.Credentials {
		c := &a.st.Credentials[i]
		if c.ID != credID {
			continue
		}
		spki, err := base64.StdEncoding.DecodeString(c.PublicKey)
		if err != nil {
			return "", err
		}
		n, err := verifyAssertion(spki, c.Alg, c.SignCount, authenticatorData, clientDataJSON, signature, ch, origins, rpID)
		if err != nil {
			return "", err
		}
		c.SignCount = n
		c.LastUsed = time.Now().UTC()
		return a.newSessionLocked(ua)
	}
	return "", errBadCredentials
}

// ---- brute-force protection ----

type loginLimiter struct {
	mu    sync.Mutex
	fails map[string]*failRecord
}

type failRecord struct {
	count int
	until time.Time
	last  time.Time
}

func newLoginLimiter() *loginLimiter { return &loginLimiter{fails: map[string]*failRecord{}} }

// Wait returns how long the client must wait before trying again.
func (l *loginLimiter) Wait(ip string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	if r, ok := l.fails[ip]; ok && time.Now().Before(r.until) {
		return time.Until(r.until)
	}
	return 0
}

func (l *loginLimiter) Fail(ip string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if len(l.fails) > 10_000 {
		l.fails = map[string]*failRecord{}
	}
	r, ok := l.fails[ip]
	if !ok || now.Sub(r.last) > 24*time.Hour {
		r = &failRecord{}
		l.fails[ip] = r
	}
	r.count++
	r.last = now
	if r.count >= 5 {
		d := time.Duration(1<<min(r.count-5, 10)) * time.Second // 1s .. ~17min
		if d > 15*time.Minute {
			d = 15 * time.Minute
		}
		r.until = now.Add(d)
	}
}

func (l *loginLimiter) Success(ip string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.fails, ip)
}
