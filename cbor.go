package main

import (
	"encoding/binary"
	"errors"
	"math"
)

// A minimal, strict CBOR (RFC 8949) decoder: just what WebAuthn needs to read
// attestation objects and COSE keys. Indefinite lengths are rejected.

var errCBOR = errors.New("cbor: malformed input")

const cborMaxDepth = 16

type cborDecoder struct {
	b []byte
	p int
}

// decodeCBOR decodes one item and returns it with the number of bytes used.
func decodeCBOR(b []byte) (any, int, error) {
	d := &cborDecoder{b: b}
	v, err := d.item(0)
	return v, d.p, err
}

func (d *cborDecoder) need(n int) error {
	if n < 0 || d.p+n > len(d.b) {
		return errCBOR
	}
	return nil
}

func (d *cborDecoder) head() (major byte, info byte, arg uint64, err error) {
	if err = d.need(1); err != nil {
		return
	}
	ib := d.b[d.p]
	d.p++
	major, info = ib>>5, ib&0x1f
	switch {
	case info < 24:
		arg = uint64(info)
	case info == 24:
		if err = d.need(1); err != nil {
			return
		}
		arg = uint64(d.b[d.p])
		d.p++
	case info == 25:
		if err = d.need(2); err != nil {
			return
		}
		arg = uint64(binary.BigEndian.Uint16(d.b[d.p:]))
		d.p += 2
	case info == 26:
		if err = d.need(4); err != nil {
			return
		}
		arg = uint64(binary.BigEndian.Uint32(d.b[d.p:]))
		d.p += 4
	case info == 27:
		if err = d.need(8); err != nil {
			return
		}
		arg = binary.BigEndian.Uint64(d.b[d.p:])
		d.p += 8
	default:
		err = errCBOR // indefinite lengths and reserved values
	}
	return
}

func (d *cborDecoder) item(depth int) (any, error) {
	if depth > cborMaxDepth {
		return nil, errCBOR
	}
	major, info, arg, err := d.head()
	if err != nil {
		return nil, err
	}
	switch major {
	case 0:
		if arg > math.MaxInt64 {
			return nil, errCBOR
		}
		return int64(arg), nil
	case 1:
		if arg > math.MaxInt64 {
			return nil, errCBOR
		}
		return -1 - int64(arg), nil
	case 2, 3:
		if arg > uint64(len(d.b)) {
			return nil, errCBOR
		}
		n := int(arg)
		if err := d.need(n); err != nil {
			return nil, err
		}
		v := d.b[d.p : d.p+n]
		d.p += n
		if major == 3 {
			return string(v), nil
		}
		return append([]byte(nil), v...), nil
	case 4:
		if arg > uint64(len(d.b)) {
			return nil, errCBOR
		}
		out := make([]any, 0, int(arg))
		for i := uint64(0); i < arg; i++ {
			v, err := d.item(depth + 1)
			if err != nil {
				return nil, err
			}
			out = append(out, v)
		}
		return out, nil
	case 5:
		if arg > uint64(len(d.b)) {
			return nil, errCBOR
		}
		out := make(map[any]any, int(arg))
		for i := uint64(0); i < arg; i++ {
			k, err := d.item(depth + 1)
			if err != nil {
				return nil, err
			}
			switch k.(type) {
			case int64, string:
			default:
				return nil, errCBOR
			}
			v, err := d.item(depth + 1)
			if err != nil {
				return nil, err
			}
			out[k] = v
		}
		return out, nil
	case 6: // tag: return the tagged item
		return d.item(depth + 1)
	case 7:
		switch {
		case info == 20:
			return false, nil
		case info == 21:
			return true, nil
		case info == 22 || info == 23:
			return nil, nil
		case info == 25:
			return float64(halfToFloat(uint16(arg))), nil
		case info == 26:
			return float64(math.Float32frombits(uint32(arg))), nil
		case info == 27:
			return math.Float64frombits(arg), nil
		}
		return nil, errCBOR
	}
	return nil, errCBOR
}

func halfToFloat(h uint16) float32 {
	sign := uint32(h>>15) << 31
	exp := (h >> 10) & 0x1f
	frac := uint32(h & 0x3ff)
	switch exp {
	case 0:
		f := float32(frac) / 1024 * float32(math.Pow(2, -14))
		if sign != 0 {
			return -f
		}
		return f
	case 0x1f:
		return math.Float32frombits(sign | 0x7f800000 | frac<<13)
	}
	return math.Float32frombits(sign | uint32(exp+112)<<23 | frac<<13)
}
