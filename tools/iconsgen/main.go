// Command iconsgen renders the PNG app icons (no dependencies).
// Usage: go run ./tools/iconsgen web/icons
//
// The mark is a tally of five on an ink square: four strokes and the
// vermilion strike that closes the group. Keep in sync with web/icons/favicon.svg
// and the inline logo in web/js/main.js.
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

type stroke struct {
	a, b  pt
	width float64
	c     color.NRGBA
}

var (
	ink   = color.NRGBA{0x1C, 0x1B, 0x18, 255}
	paper = color.NRGBA{0xF3, 0xF0, 0xE8, 255}
	red   = color.NRGBA{0xE5, 0x50, 0x36, 255}
)

// 32x32 design space, same coordinates as the SVG.
var strokes = []stroke{
	{pt{10.2, 9.4}, pt{9.9, 22.6}, 2.3, paper},
	{pt{14.1, 9}, pt{13.9, 23}, 2.3, paper},
	{pt{18, 9.5}, pt{18.2, 22.7}, 2.3, paper},
	{pt{21.8, 9.2}, pt{22.1, 22.8}, 2.3, paper},
	{pt{6.8, 19.6}, pt{25.4, 12.2}, 2.6, red},
}

func distSeg(p, a, b pt) float64 {
	dx, dy := b.x-a.x, b.y-a.y
	if dx == 0 && dy == 0 {
		return math.Hypot(p.x-a.x, p.y-a.y)
	}
	t := ((p.x-a.x)*dx + (p.y-a.y)*dy) / (dx*dx + dy*dy)
	t = math.Max(0, math.Min(1, t))
	return math.Hypot(p.x-(a.x+t*dx), p.y-(a.y+t*dy))
}

func inRoundRect(p pt, x0, y0, x1, y1, r float64) bool {
	if p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1 {
		return false
	}
	cx := math.Max(x0+r, math.Min(p.x, x1-r))
	cy := math.Max(y0+r, math.Min(p.y, y1-r))
	return math.Hypot(p.x-cx, p.y-cy) <= r
}

// render draws the mark. maskable: the background fills the canvas and the
// artwork is scaled into the safe zone.
func render(size int, maskable bool) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, size, size))
	const ss = 4
	scale := float64(size) / 32
	inner := 1.0
	if maskable {
		inner = 0.74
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
					c := ink
					q := pt{16 + (p.x-16)/inner, 16 + (p.y-16)/inner}
					for _, s := range strokes { // later strokes paint over earlier ones
						if distSeg(q, s.a, s.b) <= s.width/2 {
							c = s.c
						}
					}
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
