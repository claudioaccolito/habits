// Command iconsgen renders the PNG app icons (no dependencies).
// Usage: go run ./tools/iconsgen web/icons
//
// The mark is an "h" whose arch is a doorway, with a rising sun. Keep in sync
// with web/icons/favicon.svg and logoSVG in web/js/charts.js.
package main

import (
	"image"
	"image/color"
	"image/png"
	"log"
	"math"
	"os"
	"path/filepath"
)

type pt struct{ x, y float64 }

var (
	vermilion = color.NRGBA{0xE8, 0x51, 0x2F, 255}
	cream     = color.NRGBA{0xFF, 0xF6, 0xE9, 255}
	gold      = color.NRGBA{0xFF, 0xC2, 0x4B, 255}
)

const cx, cy = 16.0, 16.0 // centre of the 32x32 design space

func distSeg(p, a, b pt) float64 {
	dx, dy := b.x-a.x, b.y-a.y
	t := ((p.x-a.x)*dx + (p.y-a.y)*dy) / (dx*dx + dy*dy)
	t = math.Max(0, math.Min(1, t))
	return math.Hypot(p.x-(a.x+t*dx), p.y-(a.y+t*dy))
}

// colorAt returns the colour of the mark at a point of the design space.
func colorAt(p pt) color.NRGBA {
	const half = 2.3 // half the stroke width
	if math.Hypot(p.x-22.4, p.y-7.6) <= 2.9 {
		return gold
	}
	stem := distSeg(p, pt{9.2, 6.5}, pt{9.2, 25.5})
	leg := distSeg(p, pt{22.8, 19.2}, pt{22.8, 25.5})
	arch := math.Inf(1)
	if p.y <= 19.2 {
		arch = math.Abs(math.Hypot(p.x-16, p.y-19.2) - 6.8)
	}
	if math.Min(stem, math.Min(leg, arch)) <= half {
		return cream
	}
	return vermilion
}

func inRoundRect(p pt, x0, y0, x1, y1, r float64) bool {
	if p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1 {
		return false
	}
	ax := math.Max(x0+r, math.Min(p.x, x1-r))
	ay := math.Max(y0+r, math.Min(p.y, y1-r))
	return math.Hypot(p.x-ax, p.y-ay) <= r
}

// render draws the mark. maskable: the background fills the canvas and the
// artwork is scaled into the safe zone.
func render(size int, maskable bool) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, size, size))
	const ss = 4
	scale := float64(size) / 32
	inner := 1.0
	if maskable {
		inner = 0.82
	}
	for y := 0; y < size; y++ {
		for x := 0; x < size; x++ {
			var r, g, b, a float64
			for sy := 0; sy < ss; sy++ {
				for sx := 0; sx < ss; sx++ {
					p := pt{(float64(x) + (float64(sx)+.5)/ss) / scale, (float64(y) + (float64(sy)+.5)/ss) / scale}
					if !maskable && !inRoundRect(p, 0, 0, 32, 32, 8) {
						continue
					}
					c := colorAt(pt{cx + (p.x-cx)/inner, cy + (p.y-cy)/inner})
					r += float64(c.R)
					g += float64(c.G)
					b += float64(c.B)
					a += 255
				}
			}
			n := float64(ss * ss)
			if a == 0 {
				continue
			}
			cov := a / n
			img.SetNRGBA(x, y, color.NRGBA{uint8(r / (a / 255)), uint8(g / (a / 255)), uint8(b / (a / 255)), uint8(cov)})
		}
	}
	return img
}

func write(dir, name string, img image.Image) {
	f, err := os.Create(filepath.Join(dir, name))
	if err != nil {
		log.Fatal(err)
	}
	defer f.Close()
	if err := png.Encode(f, img); err != nil {
		log.Fatal(err)
	}
}

func main() {
	dir := "web/icons"
	if len(os.Args) > 1 {
		dir = os.Args[1]
	}
	write(dir, "icon-192.png", render(192, false))
	write(dir, "icon-512.png", render(512, false))
	write(dir, "icon-maskable-512.png", render(512, true))
	write(dir, "apple-touch-icon.png", render(180, true))
	log.Println("icons written to", dir)
}
