# A document's top level is always a mapping

ymprint's `load_report_config` pops `_style`, `_tablestyle` and `_doc` off the
source data, so a document whose top level is a list fails with
`MutableSequence.pop() takes from 1 to 2 positional arguments`. That happens
even though `story_builder` has a branch for lists.

Up to v0.1.6, YmStudio wrote a list whenever the top level held anything but
uniquely named sections, such as a `_py_preamble` block beside them (a des
design note). On reopening, the list's `_doc` and `_vars` items were read as
blocks rather than front matter, so the next save split them into separate
`- _doc:` / `- _vars:` items.

Now `blocksToValue` always returns a Map for the top level:

- Repeated block keys get an id (`_hc`, `_hc_2`), as ymprint's `_code_id`
  keys allow.
- Loose paragraphs become `_p` / `_p_2`, one per paragraph. At the top level
  these read back as paragraphs, not `_p` cards.
- Records become `_table: {data: …}`.
- A repeated top-level heading gets " (2)": YAML keys must be unique, and
  ymprint can't read the list that would avoid it.

`parseYmDocument` passes front matter through a top-level list, so a file
saved by an older version is repaired the next time it's saved.
