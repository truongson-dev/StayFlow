"""Every backend test belongs to one execution tier; unknown tags fail closed."""
from pathlib import Path
import re

TIERS = {"small", "integration", "migration", "live", "performance"}
TAG = re.compile(r'@(?:org\.junit\.jupiter\.api\.)?Tag\(\s*"([^"]+)"\s*\)')
# A test that starts a Spring context, whole or sliced (@SpringBootTest, @WebMvcTest, @DataJpaTest, @JdbcTest, ...), is
# never small: it needs an integration or migration tag. JUnit's own @Test-style annotations are not Spring tests.
SPRING = re.compile(
    r"(?<!\w)@(?:[\w.]+\.)?(?:(?!(?:Parameterized|Repeated)Test\b)\w+Test|AutoConfigureMockMvc)\b"
    r"|(?<!\w)@(?:[\w.]+\.)?ExtendWith\(\s*SpringExtension"
)


def inventory(root: Path):
    entries = {tier: [] for tier in sorted(TIERS)}
    for source in sorted((root / "src/test/kotlin").rglob("*.kt")):
        text = source.read_text()
        if not re.search(r'@(?:org\.junit\.jupiter\.api\.)?(?:Test|ParameterizedTest|RepeatedTest|TestFactory)\b', text):
            continue
        tags = set(TAG.findall(text))
        if tags - (TIERS | {"architecture"}):
            raise ValueError(f"Unclassified test tag in {source}: {tags}")
        tiers = tags - {"architecture"}
        if len(tiers) > 1:
            raise ValueError(f"A test class must belong to one tier: {source}")
        tier = next(iter(tiers), "small")
        if tier == "small" and ("AUTH_TEST_DATABASE_" in text or SPRING.search(text)):
            raise ValueError(f"Database and Spring context tests need an integration or migration tag: {source}")
        package = re.search(r"^package\s+([\w.]+)", text, re.MULTILINE)
        if not package or not re.search(r"\bclass\s+" + re.escape(source.stem) + r"\b", text):
            raise ValueError(f"Expected a test class matching its file: {source}")
        entries[tier].append(f"{package[1]}.{source.stem}")
    if not entries["small"] or not entries["integration"] or not entries["migration"]:
        raise ValueError("Small, integration and migration tiers must be nonempty")
    return entries
