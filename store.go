package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

// Collections the client is allowed to write. Everything is single-user and
// stored as opaque JSON documents: the domain logic lives in the client, the
// server only guarantees durability, privacy and sane limits.
var allowedCollections = map[string]bool{
	"identities": true,
	"habits":     true,
	"checkins":   true,
	"scorecard":  true,
	"reviews":    true,
	"pacts":      true,
	"settings":   true,
}

var idPattern = regexp.MustCompile(`^[A-Za-z0-9_:\-]{1,80}$`)

const (
	maxDocBytes      = 256 << 10 // a single document (a pact signature can be big-ish)
	maxDocsPerColl   = 200_000
	backupsToKeep    = 30
	dataFileName     = "data.json"
	backupDirName    = "backups"
	currentDataSchem = 1
)

type dataFile struct {
	Schema      int                                   `json:"schema"`
	Rev         int64                                 `json:"rev"`
	UpdatedAt   time.Time                             `json:"updatedAt"`
	Collections map[string]map[string]json.RawMessage `json:"collections"`
}

// Store is an in-memory document store persisted atomically to a JSON file.
type Store struct {
	mu   sync.RWMutex
	dir  string
	data dataFile
}

type Op struct {
	Op  string          `json:"op"` // "put" | "del"
	Col string          `json:"col"`
	ID  string          `json:"id"`
	Doc json.RawMessage `json:"doc,omitempty"`
}

func OpenStore(dir string) (*Store, error) {
	if err := os.MkdirAll(filepath.Join(dir, backupDirName), 0o700); err != nil {
		return nil, err
	}
	s := &Store{dir: dir}
	s.data = emptyData()
	b, err := os.ReadFile(filepath.Join(dir, dataFileName))
	switch {
	case errors.Is(err, os.ErrNotExist):
		return s, s.saveLocked()
	case err != nil:
		return nil, err
	}
	if err := json.Unmarshal(b, &s.data); err != nil {
		return nil, fmt.Errorf("data file is corrupted (%w); restore one from %s", err, filepath.Join(dir, backupDirName))
	}
	if s.data.Collections == nil {
		s.data.Collections = map[string]map[string]json.RawMessage{}
	}
	for c := range allowedCollections {
		if s.data.Collections[c] == nil {
			s.data.Collections[c] = map[string]json.RawMessage{}
		}
	}
	return s, nil
}

func emptyData() dataFile {
	d := dataFile{Schema: currentDataSchem, Collections: map[string]map[string]json.RawMessage{}}
	for c := range allowedCollections {
		d.Collections[c] = map[string]json.RawMessage{}
	}
	return d
}

// Snapshot returns the whole state as JSON.
func (s *Store) Snapshot() ([]byte, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return json.Marshal(s.data)
}

func (s *Store) Rev() int64 {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.data.Rev
}

func validateOp(o Op) error {
	if !allowedCollections[o.Col] {
		return fmt.Errorf("unknown collection %q", o.Col)
	}
	if !idPattern.MatchString(o.ID) {
		return fmt.Errorf("invalid id %q", o.ID)
	}
	switch o.Op {
	case "put":
		if len(o.Doc) == 0 || len(o.Doc) > maxDocBytes {
			return fmt.Errorf("document %s/%s has invalid size", o.Col, o.ID)
		}
		var probe map[string]any
		if err := json.Unmarshal(o.Doc, &probe); err != nil {
			return fmt.Errorf("document %s/%s must be a JSON object", o.Col, o.ID)
		}
	case "del":
	default:
		return fmt.Errorf("unknown op %q", o.Op)
	}
	return nil
}

// Apply validates and applies a batch of operations atomically.
func (s *Store) Apply(ops []Op) (int64, error) {
	for _, o := range ops {
		if err := validateOp(o); err != nil {
			return 0, err
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, o := range ops {
		coll := s.data.Collections[o.Col]
		switch o.Op {
		case "put":
			if _, exists := coll[o.ID]; !exists && len(coll) >= maxDocsPerColl {
				return 0, fmt.Errorf("collection %s is full", o.Col)
			}
			coll[o.ID] = compactJSON(o.Doc)
		case "del":
			delete(coll, o.ID)
		}
	}
	s.data.Rev++
	s.data.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return 0, err
	}
	return s.data.Rev, nil
}

// Replace swaps the whole dataset (used by import). The previous state is
// always backed up first.
func (s *Store) Replace(raw []byte) error {
	var in dataFile
	if err := json.Unmarshal(raw, &in); err != nil {
		return fmt.Errorf("invalid backup file: %w", err)
	}
	next := emptyData()
	for col, docs := range in.Collections {
		if !allowedCollections[col] {
			continue
		}
		for id, doc := range docs {
			if err := validateOp(Op{Op: "put", Col: col, ID: id, Doc: doc}); err != nil {
				return err
			}
			next.Collections[col][id] = compactJSON(doc)
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.backupLocked("pre-import"); err != nil {
		return err
	}
	next.Rev = s.data.Rev + 1
	next.UpdatedAt = time.Now().UTC()
	s.data = next
	return s.saveLocked()
}

func compactJSON(b json.RawMessage) json.RawMessage {
	var buf bytes.Buffer
	if err := json.Compact(&buf, b); err != nil {
		return append(json.RawMessage(nil), b...)
	}
	return buf.Bytes()
}

func (s *Store) saveLocked() error {
	b, err := json.Marshal(s.data)
	if err != nil {
		return err
	}
	if err := s.dailyBackupLocked(); err != nil {
		return err
	}
	return writeFileAtomic(filepath.Join(s.dir, dataFileName), b, 0o600)
}

// dailyBackupLocked copies the current data file once per day before it is
// overwritten, keeping the last backupsToKeep copies.
func (s *Store) dailyBackupLocked() error {
	name := filepath.Join(s.dir, backupDirName, "data-"+time.Now().Format("2006-01-02")+".json")
	if _, err := os.Stat(name); err == nil {
		return nil
	}
	return s.backupToLocked(name)
}

func (s *Store) backupLocked(tag string) error {
	name := filepath.Join(s.dir, backupDirName, "data-"+time.Now().Format("2006-01-02-150405")+"-"+tag+".json")
	return s.backupToLocked(name)
}

func (s *Store) backupToLocked(name string) error {
	cur, err := os.ReadFile(filepath.Join(s.dir, dataFileName))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if err := writeFileAtomic(name, cur, 0o600); err != nil {
		return err
	}
	return pruneBackups(filepath.Join(s.dir, backupDirName))
}

func pruneBackups(dir string) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	var names []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasPrefix(e.Name(), "data-") && strings.HasSuffix(e.Name(), ".json") {
			names = append(names, e.Name())
		}
	}
	sort.Strings(names)
	for len(names) > backupsToKeep {
		_ = os.Remove(filepath.Join(dir, names[0]))
		names = names[1:]
	}
	return nil
}

// writeFileAtomic writes to a temp file, fsyncs it and renames it in place so
// a crash can never leave a half-written data file behind.
func writeFileAtomic(path string, b []byte, perm os.FileMode) error {
	dir := filepath.Dir(path)
	f, err := os.CreateTemp(dir, ".tmp-*")
	if err != nil {
		return err
	}
	tmp := f.Name()
	defer os.Remove(tmp)
	if err := f.Chmod(perm); err != nil {
		f.Close()
		return err
	}
	if _, err := f.Write(b); err != nil {
		f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmp, path); err != nil {
		return err
	}
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		d.Close()
	}
	return nil
}
