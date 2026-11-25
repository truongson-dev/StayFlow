"""The one writer of workflow step outputs ($GITHUB_OUTPUT)."""
import json
import os


def encode(value):
    """bool, list and dict as compact JSON (true, [..]), everything else as str."""
    return json.dumps(value, separators=(",", ":")) if isinstance(value, (dict, list, bool)) else str(value)


def write_to(path, values):
    """Append `key=value` lines; a value with a line break could forge another output, so it is refused."""
    lines = []
    for key, value in values.items():
        value = encode(value)
        if "\n" in value or "\r" in value:
            raise ValueError("Multiline workflow output")
        lines.append(f"{key}={value}\n")
    with open(path, "a", encoding="utf-8") as stream:
        stream.write("".join(lines))


def write(**values):
    write_to(os.environ["GITHUB_OUTPUT"], values)
