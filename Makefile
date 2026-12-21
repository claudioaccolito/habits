VERSION ?= $(shell git describe --tags --exact-match 2>/dev/null)
LDFLAGS := -s -w $(if $(VERSION),-X main.version=$(VERSION:v%=%))
GO ?= go

.PHONY: build test run dist clean

build:
	CGO_ENABLED=0 $(GO) build -trimpath -ldflags "$(LDFLAGS)" -o habits .

test:
	$(GO) vet ./...
	$(GO) test ./...

run: build
	HABITS_DATA=./data ./habits

dist: test
	mkdir -p dist
	for arch in amd64 arm64 arm; do \
	  GOOS=linux GOARCH=$$arch CGO_ENABLED=0 $(GO) build -trimpath -ldflags "$(LDFLAGS)" -o dist/habits-linux-$$arch . ; \
	done
	cd dist && sha256sum habits-* > SHA256SUMS

clean:
	rm -rf dist habits
