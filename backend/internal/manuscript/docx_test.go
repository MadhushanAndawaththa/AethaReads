package manuscript

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"io"
	"strings"
	"testing"
)

// parts unzips a document and checks that every part is well-formed XML.
func parts(t *testing.T, data []byte) map[string]string {
	t.Helper()
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	out := map[string]string{}
	for _, file := range archive.File {
		reader, err := file.Open()
		if err != nil {
			t.Fatal(err)
		}
		raw, err := io.ReadAll(reader)
		if err != nil {
			t.Fatal(err)
		}
		decoder := xml.NewDecoder(bytes.NewReader(raw))
		for {
			if _, err := decoder.Token(); err == io.EOF {
				break
			} else if err != nil {
				t.Fatalf("%s is not well-formed: %v", file.Name, err)
			}
		}
		out[file.Name] = string(raw)
	}
	return out
}

func TestWriteDocx(t *testing.T) {
	var buf bytes.Buffer
	err := WriteDocx(&buf, Story{
		Title: "Salt & <Road>", Author: "නිමල්",
		Chapters: []Chapter{
			{"පළමු පරිච්ඡේදය", "පළමු පේළිය\nදෙවන **තද** පේළිය\n\n***\n\nHe said \\*no\\* and *left*.\n\n- ඔයාද?\n- ඔව්.\n\n> quoted\n\n<script>alert(1)</script>"},
			{"Two", "Bad \x01 control and ~~gone~~ [link](https://example.lk)"},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	document := parts(t, buf.Bytes())["word/document.xml"]
	for _, want := range []string{
		"Salt &amp; &lt;Road&gt;", "නිමල්", "පළමු පේළිය</w:t></w:r><w:r><w:br/></w:r>",
		"<w:b/><w:bCs/><w:cs/></w:rPr><w:t xml:space=\"preserve\">තද</w:t>", "* * *", "He said *no* and ", ">- ඔයාද?</w:t></w:r><w:r><w:br/></w:r>",
		`<w:pStyle w:val="Quote"/>`, "<w:strike/>", "[link](https://example.lk)", `<w:pStyle w:val="Heading1"/>`,
	} {
		if !strings.Contains(document, want) {
			t.Errorf("document is missing %q", want)
		}
	}
	for _, bad := range []string{"script", "\x01"} {
		if strings.Contains(document, bad) {
			t.Errorf("document contains %q", bad)
		}
	}
	if t.Failed() {
		t.Log(document)
	}
}

func TestWriteDocxWithoutChapters(t *testing.T) {
	var buf bytes.Buffer
	if err := WriteDocx(&buf, Story{Title: "Empty"}); err != nil {
		t.Fatal(err)
	}
	parts(t, buf.Bytes())
}
