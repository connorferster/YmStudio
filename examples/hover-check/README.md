# Hover check

`report.yml` puts `{{ }}` where the hover's matching can go wrong:

- **Identical lines.** "Fine print {{ T }}." appears twice, with a `_py` between them.
- **Text styles.** The lines sit before, inside and after `_textstyle` switches.
- **Partials.**
  - `part.yml` contains a line identical to one in the document, with a different value.
  - `part.yml` is included a second time with a `namespace`.
  - `outer.yml` includes `inner.yml`, and both contain that same identical line.

What the PDF shows, so what each hover should show:

| Line | Values |
|---|---|
| Before the switch / Fine print / Fine print / Back to default | one, one, two, two |
| Line (1st) / Right after the include / Line (2nd) | 1, 2, 3 |
| Namespaced `b1.M_f` / outside `M_f` / Line (last) | 2, 3, 5 |

The partials' own lines aren't in the editor, so they get no hover.
