/** The file name of a path, with either separator: "C:\\docs\\report.yml" or "/docs/report.yml" -> "report.yml". */
export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
