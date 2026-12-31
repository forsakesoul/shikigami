//go:build !darwin

package screen

import "image"

func Look() State                  { return State{Locked: true} }
func Float(uintptr)                {}
func Ring()                        {}
func Icon(string, int) image.Image { return nil }
