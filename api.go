package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type App struct {
	cfg   Config
	store *Store
	auth  *Auth
}

const (
	maxBody       = 2 << 20
	maxImportBody = 64 << 20
)

func (a *App) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]any{"ok": true})
	})
	mux.HandleFunc("GET /api/auth/status", a.handleStatus)
	mux.HandleFunc("POST /api/auth/setup", a.guard(false, a.handleSetup))
	mux.HandleFunc("POST /api/auth/login", a.guard(false, a.handleLogin))
	mux.HandleFunc("POST /api/auth/logout", a.guard(false, a.handleLogout))
	mux.HandleFunc("POST /api/auth/passkey/login/begin", a.guard(false, a.handlePasskeyLoginBegin))
	mux.HandleFunc("POST /api/auth/passkey/login/finish", a.guard(false, a.handlePasskeyLoginFinish))

	mux.HandleFunc("POST /api/auth/passkey/register/begin", a.guard(true, a.handlePasskeyRegisterBegin))
	mux.HandleFunc("POST /api/auth/passkey/register/finish", a.guard(true, a.handlePasskeyRegisterFinish))
	mux.HandleFunc("GET /api/auth/passkeys", a.guard(true, a.handlePasskeyList))
	mux.HandleFunc("DELETE /api/auth/passkeys/{id}", a.guard(true, a.handlePasskeyDelete))
	mux.HandleFunc("POST /api/auth/password", a.guard(true, a.handleChangePassword))
	mux.HandleFunc("POST /api/auth/logout-others", a.guard(true, a.handleLogoutOthers))

	mux.HandleFunc("GET /api/state", a.guard(true, a.handleState))
	mux.HandleFunc("POST /api/batch", a.guard(true, a.handleBatch))
	mux.HandleFunc("GET /api/export", a.guard(true, a.handleExport))
	mux.HandleFunc("POST /api/import", a.guard(true, a.handleImport))

	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeErr(w, 404, "not found")
	})
}

// ---- helpers ----

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]any{"error": msg})
}

func readJSON(r *http.Request, w http.ResponseWriter, limit int64, v any) error {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(v); err != nil {
		return fmt.Errorf("invalid request body: %w", err)
	}
	return nil
}

func (a *App) clientIP(r *http.Request) string {
	if a.cfg.TrustProxy {
		if v := r.Header.Get("X-Real-IP"); v != "" {
			return strings.TrimSpace(v)
		}
		if v := r.Header.Get("X-Forwarded-For"); v != "" {
			return strings.TrimSpace(strings.Split(v, ",")[0])
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func (a *App) isHTTPS(r *http.Request) bool {
	if r.TLS != nil {
		return true
	}
	return a.cfg.TrustProxy && strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

// requestOrigin is the origin the browser used to reach us.
func (a *App) requestOrigin(r *http.Request) string {
	scheme := "http"
	if a.isHTTPS(r) {
		scheme = "https"
	}
	host := r.Host
	if a.cfg.TrustProxy {
		if fh := r.Header.Get("X-Forwarded-Host"); fh != "" {
			host = strings.TrimSpace(strings.Split(fh, ",")[0])
		}
	}
	return scheme + "://" + host
}

func (a *App) allowedOrigins(r *http.Request) []string {
	if len(a.cfg.Origins) > 0 {
		return a.cfg.Origins
	}
	return []string{a.requestOrigin(r)}
}

func (a *App) rpID(r *http.Request) string {
	if a.cfg.RPID != "" {
		return a.cfg.RPID
	}
	u, err := url.Parse(a.requestOrigin(r))
	if err != nil {
		return ""
	}
	return u.Hostname()
}

// guard enforces CSRF protection on state-changing requests and, optionally,
// an authenticated session.
func (a *App) guard(needAuth bool, h func(http.ResponseWriter, *http.Request, string)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			if r.Header.Get("X-Habits") != "1" {
				writeErr(w, 403, "missing CSRF header")
				return
			}
			if o := r.Header.Get("Origin"); o != "" {
				ok := false
				for _, allowed := range a.allowedOrigins(r) {
					if o == allowed {
						ok = true
					}
				}
				if !ok {
					writeErr(w, 403, "cross-origin request refused")
					return
				}
			}
		}
		sessHash := ""
		if needAuth {
			c, err := r.Cookie(sessionCookie)
			if err != nil {
				writeErr(w, 401, "not authenticated")
				return
			}
			var ok bool
			if sessHash, ok = a.auth.Validate(c.Value); !ok {
				a.clearCookie(w, r)
				writeErr(w, 401, "session expired")
				return
			}
		}
		h(w, r, sessHash)
	}
}

func (a *App) setCookie(w http.ResponseWriter, r *http.Request, token string) {
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookie, Value: token, Path: "/",
		MaxAge: int(sessionTTL.Seconds()), HttpOnly: true,
		Secure: a.isHTTPS(r), SameSite: http.SameSiteStrictMode,
	})
}

func (a *App) clearCookie(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookie, Value: "", Path: "/", MaxAge: -1, HttpOnly: true,
		Secure: a.isHTTPS(r), SameSite: http.SameSiteStrictMode,
	})
}

func (a *App) rateLimited(w http.ResponseWriter, r *http.Request) bool {
	if d := a.auth.limiter.Wait(a.clientIP(r)); d > 0 {
		w.Header().Set("Retry-After", strconv.Itoa(int(d.Seconds())+1))
		writeErr(w, 429, fmt.Sprintf("too many attempts, retry in %ds", int(d.Seconds())+1))
		return true
	}
	return false
}

// ---- auth handlers ----

func (a *App) handleStatus(w http.ResponseWriter, r *http.Request) {
	authed := false
	if c, err := r.Cookie(sessionCookie); err == nil {
		_, authed = a.auth.Validate(c.Value)
	}
	writeJSON(w, 200, map[string]any{
		"version":    version,
		"needsSetup": !a.auth.IsSetUp(),
		"authed":     authed,
		"passkeys":   len(a.auth.PasskeyIDs()) > 0,
		"https":      a.isHTTPS(r),
	})
}

func (a *App) handleSetup(w http.ResponseWriter, r *http.Request, _ string) {
	if a.rateLimited(w, r) {
		return
	}
	var in struct{ Code, Password string }
	if err := readJSON(r, w, maxBody, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	token, err := a.auth.Setup(in.Code, in.Password, r.UserAgent())
	if err != nil {
		if errors.Is(err, errBadCredentials) {
			a.auth.limiter.Fail(a.clientIP(r))
			writeErr(w, 401, "wrong setup code")
			return
		}
		writeErr(w, 400, err.Error())
		return
	}
	_ = os.Remove(filepath.Join(a.cfg.DataDir, setupCodeFile))
	log.Print("Setup completed: password set.")
	a.setCookie(w, r, token)
	writeJSON(w, 200, map[string]any{"ok": true})
}

func (a *App) handleLogin(w http.ResponseWriter, r *http.Request, _ string) {
	if a.rateLimited(w, r) {
		return
	}
	var in struct{ Password string }
	if err := readJSON(r, w, maxBody, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	token, err := a.auth.Login(in.Password, r.UserAgent())
	if err != nil {
		a.auth.limiter.Fail(a.clientIP(r))
		log.Printf("Failed login from %s", a.clientIP(r))
		writeErr(w, 401, "wrong password")
		return
	}
	a.auth.limiter.Success(a.clientIP(r))
	a.setCookie(w, r, token)
	writeJSON(w, 200, map[string]any{"ok": true})
}

func (a *App) handleLogout(w http.ResponseWriter, r *http.Request, _ string) {
	if c, err := r.Cookie(sessionCookie); err == nil {
		a.auth.Logout(c.Value)
	}
	a.clearCookie(w, r)
	writeJSON(w, 200, map[string]any{"ok": true})
}

func (a *App) handleLogoutOthers(w http.ResponseWriter, r *http.Request, sess string) {
	n := a.auth.LogoutOthers(sess)
	writeJSON(w, 200, map[string]any{"ok": true, "closed": n})
}

func (a *App) handleChangePassword(w http.ResponseWriter, r *http.Request, sess string) {
	if a.rateLimited(w, r) {
		return
	}
	var in struct{ Current, Next string }
	if err := readJSON(r, w, maxBody, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	if err := a.auth.ChangePassword(in.Current, in.Next, sess); err != nil {
		if errors.Is(err, errBadCredentials) {
			a.auth.limiter.Fail(a.clientIP(r))
			writeErr(w, 401, "wrong current password")
			return
		}
		writeErr(w, 400, err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

type credDescriptor struct {
	Type string `json:"type"`
	ID   string `json:"id"`
}

func (a *App) descriptors() []credDescriptor {
	ids := a.auth.PasskeyIDs()
	out := make([]credDescriptor, 0, len(ids))
	for _, id := range ids {
		out = append(out, credDescriptor{Type: "public-key", ID: id})
	}
	return out
}

func (a *App) handlePasskeyRegisterBegin(w http.ResponseWriter, r *http.Request, _ string) {
	ch := a.auth.newChallenge("register")
	writeJSON(w, 200, map[string]any{
		"challenge": ch,
		"rp":        map[string]any{"name": "Habits", "id": a.rpID(r)},
		"user":      map[string]any{"id": a.auth.UserID(), "name": "habits", "displayName": "Habits"},
		"pubKeyCredParams": []map[string]any{
			{"type": "public-key", "alg": coseAlgES256},
			{"type": "public-key", "alg": coseAlgEdDSA},
			{"type": "public-key", "alg": coseAlgRS256},
		},
		"timeout":                120000,
		"attestation":            "none",
		"excludeCredentials":     a.descriptors(),
		"authenticatorSelection": map[string]any{"residentKey": "preferred", "userVerification": "preferred"},
	})
}

func decodeB64(fields ...*string) ([][]byte, error) {
	out := make([][]byte, len(fields))
	for i, f := range fields {
		b, err := b64url.DecodeString(strings.TrimRight(*f, "="))
		if err != nil {
			return nil, errors.New("invalid base64url field")
		}
		out[i] = b
	}
	return out, nil
}

func (a *App) handlePasskeyRegisterFinish(w http.ResponseWriter, r *http.Request, _ string) {
	var in struct {
		Name     string `json:"name"`
		RawID    string `json:"rawId"`
		Response struct {
			ClientDataJSON    string `json:"clientDataJSON"`
			AttestationObject string `json:"attestationObject"`
		} `json:"response"`
	}
	if err := readJSON(r, w, maxBody, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	bs, err := decodeB64(&in.RawID, &in.Response.ClientDataJSON, &in.Response.AttestationObject)
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	ch, err := a.auth.takeChallenge(bs[1], "register")
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	res, err := verifyRegistration(bs[2], bs[1], ch, a.allowedOrigins(r), a.rpID(r))
	if err != nil {
		writeErr(w, 400, "passkey rejected: "+err.Error())
		return
	}
	if string(res.CredID) != string(bs[0]) {
		writeErr(w, 400, "credential id mismatch")
		return
	}
	if err := a.auth.AddPasskey(strings.TrimSpace(in.Name), res); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

func (a *App) handlePasskeyLoginBegin(w http.ResponseWriter, r *http.Request, _ string) {
	if a.rateLimited(w, r) {
		return
	}
	if len(a.auth.PasskeyIDs()) == 0 {
		writeErr(w, 400, "no passkeys registered")
		return
	}
	writeJSON(w, 200, map[string]any{
		"challenge":        a.auth.newChallenge("login"),
		"rpId":             a.rpID(r),
		"allowCredentials": a.descriptors(),
		"userVerification": "preferred",
		"timeout":          120000,
	})
}

func (a *App) handlePasskeyLoginFinish(w http.ResponseWriter, r *http.Request, _ string) {
	if a.rateLimited(w, r) {
		return
	}
	var in struct {
		ID       string `json:"id"`
		Response struct {
			ClientDataJSON    string `json:"clientDataJSON"`
			AuthenticatorData string `json:"authenticatorData"`
			Signature         string `json:"signature"`
		} `json:"response"`
	}
	if err := readJSON(r, w, maxBody, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	bs, err := decodeB64(&in.Response.ClientDataJSON, &in.Response.AuthenticatorData, &in.Response.Signature)
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	token, err := a.auth.LoginPasskey(strings.TrimRight(in.ID, "="), bs[1], bs[0], bs[2], a.allowedOrigins(r), a.rpID(r), r.UserAgent())
	if err != nil {
		a.auth.limiter.Fail(a.clientIP(r))
		log.Printf("Failed passkey login from %s: %v", a.clientIP(r), err)
		writeErr(w, 401, "passkey not accepted")
		return
	}
	a.auth.limiter.Success(a.clientIP(r))
	a.setCookie(w, r, token)
	writeJSON(w, 200, map[string]any{"ok": true})
}

func (a *App) handlePasskeyList(w http.ResponseWriter, r *http.Request, _ string) {
	type item struct {
		ID        string    `json:"id"`
		Name      string    `json:"name"`
		CreatedAt time.Time `json:"createdAt"`
		LastUsed  time.Time `json:"lastUsed"`
	}
	var out []item
	for _, c := range a.auth.Passkeys() {
		out = append(out, item{c.ID, c.Name, c.CreatedAt, c.LastUsed})
	}
	writeJSON(w, 200, map[string]any{"passkeys": out, "sessions": a.auth.SessionCount(), "rpId": a.rpID(r)})
}

func (a *App) handlePasskeyDelete(w http.ResponseWriter, r *http.Request, _ string) {
	if !a.auth.RemovePasskey(r.PathValue("id")) {
		writeErr(w, 404, "passkey not found")
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

// ---- data handlers ----

func (a *App) handleState(w http.ResponseWriter, r *http.Request, _ string) {
	b, err := a.store.Snapshot()
	if err != nil {
		writeErr(w, 500, err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(b)
}

func (a *App) handleBatch(w http.ResponseWriter, r *http.Request, _ string) {
	var in struct {
		Ops []Op `json:"ops"`
	}
	if err := readJSON(r, w, maxBody*4, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	if len(in.Ops) == 0 || len(in.Ops) > 5000 {
		writeErr(w, 400, "batch must contain 1..5000 operations")
		return
	}
	rev, err := a.store.Apply(in.Ops)
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "rev": rev})
}

func (a *App) handleExport(w http.ResponseWriter, r *http.Request, _ string) {
	b, err := a.store.Snapshot()
	if err != nil {
		writeErr(w, 500, err.Error())
		return
	}
	name := "habits-backup-" + time.Now().Format("2006-01-02") + ".json"
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(b)
}

func (a *App) handleImport(w http.ResponseWriter, r *http.Request, _ string) {
	r.Body = http.MaxBytesReader(w, r.Body, maxImportBody)
	b, err := io.ReadAll(r.Body)
	if err != nil {
		writeErr(w, 400, "backup too large or unreadable")
		return
	}
	if err := a.store.Replace(b); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	log.Print("Data imported from backup (previous data saved in backups/).")
	writeJSON(w, 200, map[string]any{"ok": true, "rev": a.store.Rev()})
}
