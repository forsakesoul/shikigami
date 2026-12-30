package words

// Tongue names the choice of the language for somebody who cannot read the
// language that is on: also in English.
func (t *Text) Tongue() string {
	if t.Language == en.Language {
		return t.Language
	}
	return t.Language + " · " + en.Language
}
