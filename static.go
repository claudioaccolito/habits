package main

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"errors"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strings"
)

//go:embed web
var webFS embed.FS

type staticFile struct {
	body  []byte
	gz    []byte
	ctype string
	etag  string
}

// staticFiles serves the embedded web app from memory, pre-compressed and
// with strong ETags, so the browser revalidates cheaply after each upgrade.
type staticFiles map[string]*staticFile

func newStaticFiles() (staticFiles, error) {
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")
	_ = mime.AddExtensionType(".js", "text/javascript; charset=utf-8")
	_ = mime.AddExtensionType(".woff2", "font/woff2")
	files := staticFiles{}
	root, err := fs.Sub(webFS, "web")
	if err != nil {
		return nil, err
	}
	err = fs.WalkDir(root, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		b, err := fs.ReadFile(root, p)
		if err != nil {
			return err
		}
		if p == "index.html" {
			if b, err = serverMode(b); err != nil {
				return err
			}
		}
		sum := sha256.Sum256(b)
		f := &staticFile{body: b, etag: `"` + hex.EncodeToString(sum[:8]) + `"`}
		f.ctype = mime.TypeByExtension(path.Ext(p))
		if f.ctype == "" {
			f.ctype = "application/octet-stream"
		}
		if isCompressible(f.ctype) && len(b) > 512 {
			var buf bytes.Buffer
			zw, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
			_, _ = zw.Write(b)
			_ = zw.Close()
			if buf.Len() < len(b) {
				f.gz = buf.Bytes()
			}
		}
		files["/"+p] = f
		return nil
	})
	return files, err
}

// serverMode tells the web app that it has a server. The files in web/ are the
// serverless app (data stays in the browser), ready for any static host.
func serverMode(index []byte) ([]byte, error) {
	local, server := []byte(`name="habits-mode" content="local"`), []byte(`name="habits-mode" content="server"`)
	if bytes.Count(index, local) != 1 {
		return nil, errors.New("web/index.html: habits-mode marker not found")
	}
	return bytes.Replace(index, local, server, 1), nil
}

func isCompressible(ct string) bool {
	return strings.HasPrefix(ct, "text/") || strings.Contains(ct, "javascript") ||
		strings.Contains(ct, "json") || strings.Contains(ct, "svg")
}

func (s staticFiles) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	p := r.URL.Path
	if p == "/" {
		p = "/index.html"
	}
	f, ok := s[p]
	if !ok {
		http.NotFound(w, r)
		return
	}
	h := w.Header()
	h.Set("Content-Type", f.ctype)
	h.Set("ETag", f.etag)
	h.Set("Vary", "Accept-Encoding")
	// Always revalidate: tiny 304s, and upgrades are picked up immediately.
	h.Set("Cache-Control", "no-cache")
	if p == "/sw.js" {
		h.Set("Service-Worker-Allowed", "/")
	}
	if match := r.Header.Get("If-None-Match"); match != "" && strings.Contains(match, f.etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	body := f.body
	if f.gz != nil && strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		h.Set("Content-Encoding", "gzip")
		body = f.gz
	}
	if r.Method == http.MethodHead {
		return
	}
	_, _ = w.Write(body)
}
