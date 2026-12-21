// Command iconsgen renders the PNG app icons (no dependencies).
// Usage: go run ./tools/iconsgen web/icons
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

// The logo, in a 32x32 design space: rounded square, gradient, rising curve, dot.
func bezier(p0, p1, p2, p3 pt, n int) []pt {
	out := make([]pt, 0, n+1)
	for i := 0; i <= n; i++ {
		t := float64(i) / float64(n)
		u := 1 - t
		out = append(out, pt{
			u*u*u*p0.x + 3*u*u*t*p1.x + 3*u*t*t*p2.x + t*t*t*p3.x,
			u*u*u*p0.y + 3*u*u*t*p1.y + 3*u*t*t*p2.y + t*t*t*p3.y,
		})
	}
	return out
}

var curve = append(
	bezier(pt{7, 23}, pt{13, 23}, pt{16, 21}, pt{19, 17}, 40),
	bezier(pt{19, 17}, pt{22, 13}, pt{23, 10}, pt{25, 9}, 40)...,
)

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

func lerp(a, b uint8, t float64) float64 { return float64(a) + (float64(b)-float64(a))*t }

// render draws the logo. full: background covers the whole canvas (maskable)
// and the artwork is scaled into the safe zone.
func render(size int, maskable bool) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, size, size))
	const ss = 4
	scale := float64(size) / 32
	inner := 1.0
	if maskable {
		inner = 0.72
	}
	c1 := color.NRGBA{0x8b, 0x5c, 0xf6, 255}
	c2 := color.NRGBA{0x22, 0xd3, 0xee, 255}
	for y := 0; y < size; y++ {
		for x := 0; x < size; x++ {
			var r, g, b, a float64
			for sy := 0; sy < ss; sy++ {
				for sx := 0; sx < ss; sx++ {
					p := pt{(float64(x) + (float64(sx)+.5)/ss) / scale, (float64(y) + (float64(sy)+.5)/ss) / scale}
					inside := maskable || inRoundRect(p, 0, 0, 32, 32, 9)
					if !inside {
						continue
					}
					t := math.Max(0, math.Min(1, (p.x+(32-p.y))/64))
					cr, cg, cb := lerp(c1.R, c2.R, t), lerp(c1.G, c2.G, t), lerp(c1.B, c2.B, t)
					// artwork coordinates, scaled around the centre
					q := pt{(p.x-16)/inner + 16, (p.y-16)/inner + 16}
					d := math.Inf(1)
					for i := 1; i < len(curve); i++ {
						d = math.Min(d, distSeg(q, curve[i-1], curve[i]))
					}
					if d <= 1.3 || math.Hypot(q.x-25, q.y-9) <= 2.6 {
						cr, cg, cb = 255, 255, 255
					}
					r += cr
					g += cg
					b += cb
					a += 255
				}
			}
			n := float64(ss * ss)
			if a == 0 {
				continue
			}
			cov := a / 255
			img.SetNRGBA(x, y, color.NRGBA{uint8(r / cov), uint8(g / cov), uint8(b / cov), uint8(a / n)})
		}
	}
	return img
}

func save(dir, name string, img image.Image) {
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
	save(dir, "icon-192.png", render(192, false))
	save(dir, "icon-512.png", render(512, false))
	save(dir, "icon-maskable-512.png", render(512, true))
	save(dir, "apple-touch-icon.png", render(180, true))
}
