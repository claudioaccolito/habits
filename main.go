// Habits: a private, self-hosted app to build better habits with the
// four laws of behavior change. Zero dependencies: Go standard library only.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

var version = "1.0.0"

const setupCodeFile = "setup-code.txt"

type Config struct {
	Addr       string
	DataDir    string
	Origins    []string // explicit allowed origins (recommended behind a proxy)
	RPID       string   // WebAuthn relying party id (defaults to origin host)
	TLSCert    string
	TLSKey     string
	TrustProxy bool
	SetupCode  string
}

func env(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

func loadConfig(args []string) (Config, bool, bool, error) {
	fs := flag.NewFlagSet("habits", flag.ContinueOnError)
	c := Config{}
	fs.StringVar(&c.Addr, "addr", env("HABITS_ADDR", ":8080"), "listen address (HABITS_ADDR)")
	fs.StringVar(&c.DataDir, "data", env("HABITS_DATA", "./data"), "data directory (HABITS_DATA)")
	origin := fs.String("origin", env("HABITS_ORIGIN", ""), "public origin(s), comma separated, e.g. https://habits.home.lan (HABITS_ORIGIN)")
	fs.StringVar(&c.RPID, "rp-id", env("HABITS_RP_ID", ""), "passkey relying party id, defaults to the origin host (HABITS_RP_ID)")
	fs.StringVar(&c.TLSCert, "tls-cert", env("HABITS_TLS_CERT", ""), "TLS certificate file (HABITS_TLS_CERT)")
	fs.StringVar(&c.TLSKey, "tls-key", env("HABITS_TLS_KEY", ""), "TLS key file (HABITS_TLS_KEY)")
	trust := fs.Bool("trust-proxy", env("HABITS_TRUST_PROXY", "false") == "true", "trust X-Forwarded-* headers from a reverse proxy (HABITS_TRUST_PROXY)")
	fs.StringVar(&c.SetupCode, "setup-code", env("HABITS_SETUP_CODE", ""), "preset one-time setup code (HABITS_SETUP_CODE)")
	reset := fs.Bool("reset-password", false, "remove the password, passkeys and sessions (your data is kept), then exit")
	showVersion := fs.Bool("version", false, "print version and exit")
	if err := fs.Parse(args); err != nil {
		return c, false, false, err
	}
	c.TrustProxy = *trust
	for _, o := range strings.Split(*origin, ",") {
		o = strings.TrimRight(strings.TrimSpace(o), "/")
		if o == "" {
			continue
		}
		u, err := url.Parse(o)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.Path != "" {
			return c, false, false, fmt.Errorf("invalid origin %q: use scheme://host[:port]", o)
		}
		c.Origins = append(c.Origins, u.Scheme+"://"+u.Host)
	}
	if c.RPID == "" && len(c.Origins) > 0 {
		u, _ := url.Parse(c.Origins[0])
		c.RPID = u.Hostname()
	}
	if (c.TLSCert == "") != (c.TLSKey == "") {
		return c, false, false, errors.New("set both HABITS_TLS_CERT and HABITS_TLS_KEY")
	}
	return c, *reset, *showVersion, nil
}

func main() {
	log.SetFlags(log.LstdFlags)
	cfg, reset, showVersion, err := loadConfig(os.Args[1:])
	if err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return
		}
		log.Fatal(err)
	}
	if showVersion {
		fmt.Println("habits", version)
		return
	}
	if err := os.MkdirAll(cfg.DataDir, 0o700); err != nil {
		log.Fatal(err)
	}
	if reset {
		p := filepath.Join(cfg.DataDir, authFileName)
		if err := os.Remove(p); err != nil && !errors.Is(err, os.ErrNotExist) {
			log.Fatal(err)
		}
		fmt.Println("Password, passkeys and sessions removed. Your habits are untouched.")
		fmt.Println("Restart the service: a new setup code will be printed in the log.")
		return
	}

	store, err := OpenStore(cfg.DataDir)
	if err != nil {
		log.Fatal(err)
	}
	auth, err := OpenAuth(cfg.DataDir, cfg.SetupCode)
	if err != nil {
		log.Fatal(err)
	}
	static, err := newStaticFiles()
	if err != nil {
		log.Fatal(err)
	}

	app := &App{cfg: cfg, store: store, auth: auth}
	mux := http.NewServeMux()
	app.routes(mux)
	mux.Handle("/", static)

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           securityHeaders(mux),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       60 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    64 << 10,
	}

	log.Printf("Habits %s — data in %s", version, absPath(cfg.DataDir))
	if code := auth.SetupCode(); code != "" {
		codeFile := filepath.Join(cfg.DataDir, setupCodeFile)
		_ = writeFileAtomic(codeFile, []byte(code+"\n"), 0o600)
		log.Printf("┌──────────────────────────────────────────────┐")
		log.Printf("│  FIRST RUN — setup code: %-20s│", code)
		log.Printf("│  Open the app and enter it to set a password │")
		log.Printf("└──────────────────────────────────────────────┘")
		log.Printf("(also saved in %s, deleted after setup)", codeFile)
	} else {
		_ = os.Remove(filepath.Join(cfg.DataDir, setupCodeFile))
	}
	if len(cfg.Origins) == 0 {
		log.Printf("Tip: set HABITS_ORIGIN (e.g. https://habits.home.lan) to pin the public address used for passkeys.")
	}

	ln, err := net.Listen("tcp", cfg.Addr)
	if err != nil {
		log.Fatal(err)
	}
	go func() {
		var err error
		if cfg.TLSCert != "" {
			log.Printf("Listening on https://%s", cfg.Addr)
			err = srv.ServeTLS(ln, cfg.TLSCert, cfg.TLSKey)
		} else {
			log.Printf("Listening on http://%s", cfg.Addr)
			err = srv.Serve(ln)
		}
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop
	log.Print("Shutting down…")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}

func absPath(p string) string {
	if a, err := filepath.Abs(p); err == nil {
		return a
	}
	return p
}

// securityHeaders applies a strict, privacy-first policy to every response:
// the app only ever talks to its own origin, never to third parties.
func securityHeaders(next http.Handler) http.Handler {
	csp := strings.Join([]string{
		"default-src 'self'",
		"script-src 'self'",
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: blob:",
		"font-src 'self'",
		"connect-src 'self'",
		"manifest-src 'self'",
		"worker-src 'self'",
		"object-src 'none'",
		"base-uri 'none'",
		"form-action 'self'",
		"frame-ancestors 'none'",
	}, "; ")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()")
		h.Set("X-Robots-Tag", "noindex, nofollow")
		if r.TLS != nil {
			h.Set("Strict-Transport-Security", "max-age=31536000")
		}
		next.ServeHTTP(w, r)
	})
}
