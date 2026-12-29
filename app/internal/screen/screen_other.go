//go:build !darwin

package screen

func Look() State   { return State{Locked: true} }
func Float(uintptr) {}
func Ring()         {}
