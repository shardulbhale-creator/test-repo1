/**
 * Strictly Language-Isolated Code Autocomplete / Suggestion Engine.
 *
 * Guarantee:
 * - Each language has its own completely isolated suggestion bank.
 * - Suggestions for Python NEVER leak into JS/HTML/CSS/SQL/C/C++/Java, and vice versa.
 * - Local identifiers are scanned ONLY from the currently active editor buffer.
 */

const PYTHON_COMMON = [
  // Keywords & Control Flow
  { label: "def", insert: "def $0():\n    pass", kind: "KW", desc: "Define function" },
  { label: "class", insert: "class $0:\n    def __init__(self):\n        pass", kind: "KW", desc: "Define class" },
  { label: "return", insert: "return $0", kind: "KW", desc: "Return value" },
  { label: "if", insert: "if $0:\n    ", kind: "KW", desc: "If condition" },
  { label: "elif", insert: "elif $0:\n    ", kind: "KW", desc: "Else-if condition" },
  { label: "else", insert: "else:\n    $0", kind: "KW", desc: "Else branch" },
  { label: "for", insert: "for $0 in range():\n    ", kind: "SNIP", desc: "For loop" },
  { label: "for item", insert: "for item in $0:\n    ", kind: "SNIP", desc: "Iterate iterable" },
  { label: "while", insert: "while $0:\n    ", kind: "KW", desc: "While loop" },
  { label: "break", insert: "break", kind: "KW", desc: "Exit loop" },
  { label: "continue", insert: "continue", kind: "KW", desc: "Skip iteration" },
  { label: "pass", insert: "pass", kind: "KW", desc: "No-op placeholder" },
  { label: "import", insert: "import $0", kind: "KW", desc: "Import module" },
  { label: "from", insert: "from $0 import ", kind: "KW", desc: "Import symbol" },
  { label: "as", insert: "as ", kind: "KW", desc: "Alias import/with" },
  { label: "try", insert: "try:\n    $0\nexcept Exception as e:\n    print(e)", kind: "SNIP", desc: "Try / except block" },
  { label: "except", insert: "except $0 as e:\n    ", kind: "KW", desc: "Catch exception" },
  { label: "finally", insert: "finally:\n    $0", kind: "KW", desc: "Finally block" },
  { label: "with open", insert: "with open(\"$0\", \"r\", encoding=\"utf-8\") as f:\n    data = f.read()", kind: "SNIP", desc: "Read file safely" },
  { label: "lambda", insert: "lambda x: $0", kind: "KW", desc: "Anonymous function" },
  { label: "yield", insert: "yield $0", kind: "KW", desc: "Generator yield" },
  { label: "async def", insert: "async def $0():\n    ", kind: "KW", desc: "Async function" },
  { label: "await", insert: "await $0", kind: "KW", desc: "Await coroutine" },
  { label: "True", insert: "True", kind: "KW", desc: "Boolean true" },
  { label: "False", insert: "False", kind: "KW", desc: "Boolean false" },
  { label: "None", insert: "None", kind: "KW", desc: "Null value" },
  { label: "and", insert: "and ", kind: "KW", desc: "Logical AND" },
  { label: "or", insert: "or ", kind: "KW", desc: "Logical OR" },
  { label: "not", insert: "not ", kind: "KW", desc: "Logical NOT" },
  { label: "in", insert: "in ", kind: "KW", desc: "Membership check" },
  { label: "is", insert: "is ", kind: "KW", desc: "Identity check" },
  { label: "if __name__", insert: "if __name__ == \"__main__\":\n    $0", kind: "SNIP", desc: "Main entrypoint" },
  // Built-in Functions
  { label: "print()", insert: "print($0)", kind: "FN", desc: "Print to stdout" },
  { label: "print(f)", insert: "print(f\"$0\")", kind: "SNIP", desc: "Formatted f-string print" },
  { label: "input()", insert: "input(\"$0\")", kind: "FN", desc: "Read user input" },
  { label: "len()", insert: "len($0)", kind: "FN", desc: "Length of object" },
  { label: "range()", insert: "range($0)", kind: "FN", desc: "Sequence of ints" },
  { label: "enumerate()", insert: "enumerate($0)", kind: "FN", desc: "Index + value pairs" },
  { label: "zip()", insert: "zip($0)", kind: "FN", desc: "Pair iterables" },
  { label: "sorted()", insert: "sorted($0)", kind: "FN", desc: "Return sorted list" },
  { label: "sum()", insert: "sum($0)", kind: "FN", desc: "Sum iterable" },
  { label: "min()", insert: "min($0)", kind: "FN", desc: "Minimum value" },
  { label: "max()", insert: "max($0)", kind: "FN", desc: "Maximum value" },
  { label: "abs()", insert: "abs($0)", kind: "FN", desc: "Absolute value" },
  { label: "round()", insert: "round($0, 2)", kind: "FN", desc: "Round number" },
  { label: "map()", insert: "map($0, )", kind: "FN", desc: "Apply fn to items" },
  { label: "filter()", insert: "filter($0, )", kind: "FN", desc: "Filter items" },
  { label: "type()", insert: "type($0)", kind: "FN", desc: "Object type" },
  { label: "isinstance()", insert: "isinstance($0, )", kind: "FN", desc: "Type check" },
  { label: "int()", insert: "int($0)", kind: "FN", desc: "Convert to int" },
  { label: "float()", insert: "float($0)", kind: "FN", desc: "Convert to float" },
  { label: "str()", insert: "str($0)", kind: "FN", desc: "Convert to string" },
  { label: "list()", insert: "list($0)", kind: "FN", desc: "Create list" },
  { label: "dict()", insert: "dict($0)", kind: "FN", desc: "Create dictionary" },
  { label: "set()", insert: "set($0)", kind: "FN", desc: "Create set" },
  { label: "tuple()", insert: "tuple($0)", kind: "FN", desc: "Create tuple" },
  { label: "append()", insert: "append($0)", kind: "FN", desc: "List append" },
  { label: "extend()", insert: "extend($0)", kind: "FN", desc: "List extend" },
  { label: "pop()", insert: "pop($0)", kind: "FN", desc: "Remove & return item" },
  { label: "split()", insert: "split(\"$0\")", kind: "FN", desc: "Split string" },
  { label: "join()", insert: "join($0)", kind: "FN", desc: "Join strings" },
  { label: "strip()", insert: "strip()", kind: "FN", desc: "Trim whitespace" },
  { label: "replace()", insert: "replace(\"$0\", \"\")", kind: "FN", desc: "Replace substring" },
  { label: "lower()", insert: "lower()", kind: "FN", desc: "Lowercase string" },
  { label: "upper()", insert: "upper()", kind: "FN", desc: "Uppercase string" },
  { label: "items()", insert: "items()", kind: "FN", desc: "Dict key/value pairs" },
  { label: "keys()", insert: "keys()", kind: "FN", desc: "Dict keys" },
  { label: "values()", insert: "values()", kind: "FN", desc: "Dict values" },
  { label: "get()", insert: "get($0)", kind: "FN", desc: "Safe dict lookup" },
  { label: "match", insert: "match $0:\n    case _:\n        pass", kind: "SNIP", desc: "Structural match (3.10+)" },
  { label: "list comp", insert: "[$0 for x in items]", kind: "SNIP", desc: "List comprehension" },
  { label: "dict comp", insert: "{k: v for k, v in $0.items()}", kind: "SNIP", desc: "Dict comprehension" },
  { label: "import math", insert: "import math", kind: "LIB", desc: "Math stdlib" },
  { label: "import json", insert: "import json", kind: "LIB", desc: "JSON stdlib" },
  { label: "import collections", insert: "from collections import Counter, defaultdict", kind: "LIB", desc: "Collections stdlib" },
  { label: "import statistics", insert: "import statistics", kind: "LIB", desc: "Stats stdlib" },
];

const PYTHON_ML_EXTRA = [
  { label: "import numpy as np", insert: "import numpy as np", kind: "LIB", desc: "Import NumPy" },
  { label: "import pandas as pd", insert: "import pandas as pd", kind: "LIB", desc: "Import Pandas" },
  { label: "import matplotlib.pyplot as plt", insert: "import matplotlib.pyplot as plt", kind: "LIB", desc: "Import Matplotlib" },
  { label: "from sklearn", insert: "from sklearn.model_selection import train_test_split", kind: "LIB", desc: "Scikit-learn split" },
  { label: "np.array()", insert: "np.array([$0])", kind: "FN", desc: "Create NumPy array" },
  { label: "np.zeros()", insert: "np.zeros(($0,))", kind: "FN", desc: "Zero-filled array" },
  { label: "np.ones()", insert: "np.ones(($0,))", kind: "FN", desc: "Ones-filled array" },
  { label: "np.arange()", insert: "np.arange($0)", kind: "FN", desc: "Range array" },
  { label: "np.linspace()", insert: "np.linspace($0, 1, 10)", kind: "FN", desc: "Evenly spaced array" },
  { label: "np.mean()", insert: "np.mean($0)", kind: "FN", desc: "Array mean" },
  { label: "np.median()", insert: "np.median($0)", kind: "FN", desc: "Array median" },
  { label: "np.std()", insert: "np.std($0)", kind: "FN", desc: "Standard deviation" },
  { label: "np.where()", insert: "np.where($0, 1, 0)", kind: "FN", desc: "Conditional select" },
  { label: "np.dot()", insert: "np.dot($0, )", kind: "FN", desc: "Dot product" },
  { label: "np.reshape()", insert: "np.reshape($0, (-1, 1))", kind: "FN", desc: "Reshape array" },
  { label: "pd.DataFrame()", insert: "pd.DataFrame({\n    \"col\": [$0],\n})", kind: "SNIP", desc: "Create DataFrame" },
  { label: "pd.Series()", insert: "pd.Series([$0])", kind: "FN", desc: "Create Series" },
  { label: "pd.read_csv()", insert: "pd.read_csv(\"$0\")", kind: "FN", desc: "Load CSV file" },
  { label: "df.head()", insert: "df.head($0)", kind: "FN", desc: "First N rows" },
  { label: "df.tail()", insert: "df.tail($0)", kind: "FN", desc: "Last N rows" },
  { label: "df.info()", insert: "df.info()", kind: "FN", desc: "DataFrame schema" },
  { label: "df.describe()", insert: "df.describe()", kind: "FN", desc: "Summary stats" },
  { label: "df.groupby()", insert: "df.groupby(\"$0\").mean()", kind: "FN", desc: "Group & aggregate" },
  { label: "df.dropna()", insert: "df.dropna()", kind: "FN", desc: "Remove missing rows" },
  { label: "df.fillna()", insert: "df.fillna($0)", kind: "FN", desc: "Fill missing values" },
  { label: "df.sort_values()", insert: "df.sort_values(by=\"$0\", ascending=False)", kind: "FN", desc: "Sort DataFrame" },
  { label: "df.to_string()", insert: "df.to_string(index=False)", kind: "FN", desc: "Pretty print table" },
  { label: "statistics.mean()", insert: "statistics.mean($0)", kind: "FN", desc: "Stdlib mean" },
  { label: "statistics.median()", insert: "statistics.median($0)", kind: "FN", desc: "Stdlib median" },
  { label: "statistics.pstdev()", insert: "statistics.pstdev($0)", kind: "FN", desc: "Population std dev" },
  { label: "statistics.variance()", insert: "statistics.variance($0)", kind: "FN", desc: "Sample variance" },
];

const HTML_BANK = [
  { label: "!", insert: "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\" />\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\n  <title>$0Document</title>\n</head>\n<body>\n  \n</body>\n</html>", kind: "SNIP", desc: "HTML5 boilerplate" },
  { label: "<div>", insert: "<div class=\"$0\">\n  \n</div>", kind: "TAG", desc: "Block container" },
  { label: "<span>", insert: "<span>$0</span>", kind: "TAG", desc: "Inline text wrapper" },
  { label: "<h1>", insert: "<h1>$0</h1>", kind: "TAG", desc: "Main heading" },
  { label: "<h2>", insert: "<h2>$0</h2>", kind: "TAG", desc: "Sub heading" },
  { label: "<h3>", insert: "<h3>$0</h3>", kind: "TAG", desc: "Section heading" },
  { label: "<p>", insert: "<p>$0</p>", kind: "TAG", desc: "Paragraph" },
  { label: "<a>", insert: "<a href=\"$0\" target=\"_blank\" rel=\"noreferrer\">Link</a>", kind: "TAG", desc: "Hyperlink" },
  { label: "<img>", insert: "<img src=\"$0\" alt=\"Image\" style=\"max-width: 100%; border-radius: 12px;\" />", kind: "TAG", desc: "Image element" },
  { label: "<video>", insert: "<video controls playsinline style=\"max-width: 100%; border-radius: 12px;\">\n  <source src=\"$0\" type=\"video/mp4\" />\n</video>", kind: "TAG", desc: "HTML5 video player" },
  { label: "<iframe>", insert: "<iframe src=\"$0\" width=\"560\" height=\"315\" allowfullscreen></iframe>", kind: "TAG", desc: "Embed frame / YouTube" },
  { label: "<button>", insert: "<button type=\"button\" onclick=\"$0\">Click Me</button>", kind: "TAG", desc: "Clickable button" },
  { label: "<input>", insert: "<input type=\"text\" placeholder=\"$0\" />", kind: "TAG", desc: "Text input" },
  { label: "<form>", insert: "<form>\n  $0\n  <button type=\"submit\">Submit</button>\n</form>", kind: "TAG", desc: "Form wrapper" },
  { label: "<label>", insert: "<label for=\"$0\"></label>", kind: "TAG", desc: "Form label" },
  { label: "<textarea>", insert: "<textarea rows=\"4\" placeholder=\"$0\"></textarea>", kind: "TAG", desc: "Multi-line input" },
  { label: "<select>", insert: "<select>\n  <option value=\"\">$0Option 1</option>\n</select>", kind: "TAG", desc: "Dropdown select" },
  { label: "<ul>", insert: "<ul>\n  <li>$0</li>\n</ul>", kind: "TAG", desc: "Bullet list" },
  { label: "<ol>", insert: "<ol>\n  <li>$0</li>\n</ol>", kind: "TAG", desc: "Numbered list" },
  { label: "<li>", insert: "<li>$0</li>", kind: "TAG", desc: "List item" },
  { label: "<table>", insert: "<table>\n  <thead>\n    <tr><th>$0Header</th></tr>\n  </thead>\n  <tbody>\n    <tr><td>Cell</td></tr>\n  </tbody>\n</table>", kind: "SNIP", desc: "HTML table" },
  { label: "<section>", insert: "<section>\n  $0\n</section>", kind: "TAG", desc: "Semantic section" },
  { label: "<header>", insert: "<header>\n  $0\n</header>", kind: "TAG", desc: "Page/section header" },
  { label: "<nav>", insert: "<nav>\n  $0\n</nav>", kind: "TAG", desc: "Navigation bar" },
  { label: "<main>", insert: "<main>\n  $0\n</main>", kind: "TAG", desc: "Main content" },
  { label: "<footer>", insert: "<footer>\n  $0\n</footer>", kind: "TAG", desc: "Footer section" },
  { label: "<article>", insert: "<article>\n  $0\n</article>", kind: "TAG", desc: "Article card" },
  { label: "<card>", insert: "<div class=\"card\">\n  <h3>$0Title</h3>\n  <p>Description here</p>\n</div>", kind: "SNIP", desc: "Card component" },
  { label: "<audio>", insert: "<audio controls src=\"$0\"></audio>", kind: "TAG", desc: "Audio player" },
  { label: "<br />", insert: "<br />", kind: "TAG", desc: "Line break" },
  { label: "<hr />", insert: "<hr />", kind: "TAG", desc: "Horizontal divider" },
  { label: "class=", insert: "class=\"$0\"", kind: "PROP", desc: "CSS class attribute" },
  { label: "id=", insert: "id=\"$0\"", kind: "PROP", desc: "Unique element ID" },
  { label: "style=", insert: "style=\"$0\"", kind: "PROP", desc: "Inline CSS style" },
  { label: "src=", insert: "src=\"$0\"", kind: "PROP", desc: "Media source URL" },
  { label: "href=", insert: "href=\"$0\"", kind: "PROP", desc: "Link target URL" },
  { label: "alt=", insert: "alt=\"$0\"", kind: "PROP", desc: "Image alt text" },
  { label: "placeholder=", insert: "placeholder=\"$0\"", kind: "PROP", desc: "Input hint text" },
  { label: "onclick=", insert: "onclick=\"$0\"", kind: "PROP", desc: "Click handler" },
];

const CSS_BANK = [
  { label: "display: flex", insert: "display: flex;\nalign-items: center;\njustify-content: $0center;", kind: "SNIP", desc: "Flexbox center layout" },
  { label: "display: grid", insert: "display: grid;\ngrid-template-columns: repeat(auto-fit, minmax(220px, 1fr));\ngap: $016px;", kind: "SNIP", desc: "Responsive CSS Grid" },
  { label: "display", insert: "display: $0;", kind: "PROP", desc: "Layout display mode" },
  { label: "flex-direction", insert: "flex-direction: $0column;", kind: "PROP", desc: "Flex axis direction" },
  { label: "justify-content", insert: "justify-content: $0space-between;", kind: "PROP", desc: "Horizontal align" },
  { label: "align-items", insert: "align-items: $0center;", kind: "PROP", desc: "Vertical align" },
  { label: "flex-wrap", insert: "flex-wrap: wrap;", kind: "PROP", desc: "Wrap flex items" },
  { label: "gap", insert: "gap: $012px;", kind: "PROP", desc: "Flex/Grid spacing" },
  { label: "background", insert: "background: $0;", kind: "PROP", desc: "Background fill" },
  { label: "background-gradient", insert: "background: linear-gradient(135deg, $0#2563eb, #7c3aed);", kind: "SNIP", desc: "Gradient background" },
  { label: "background-color", insert: "background-color: $0;", kind: "PROP", desc: "Solid bg color" },
  { label: "color", insert: "color: $0;", kind: "PROP", desc: "Text color" },
  { label: "font-family", insert: "font-family: $0system-ui, sans-serif;", kind: "PROP", desc: "Font stack" },
  { label: "font-size", insert: "font-size: $016px;", kind: "PROP", desc: "Text size" },
  { label: "font-weight", insert: "font-weight: $0700;", kind: "PROP", desc: "Text weight" },
  { label: "line-height", insert: "line-height: $01.5;", kind: "PROP", desc: "Line spacing" },
  { label: "text-align", insert: "text-align: $0center;", kind: "PROP", desc: "Text alignment" },
  { label: "text-decoration", insert: "text-decoration: $0none;", kind: "PROP", desc: "Underline / none" },
  { label: "letter-spacing", insert: "letter-spacing: $00.5px;", kind: "PROP", desc: "Character spacing" },
  { label: "width", insert: "width: $0100%;", kind: "PROP", desc: "Element width" },
  { label: "max-width", insert: "max-width: $0100%;", kind: "PROP", desc: "Maximum width" },
  { label: "height", insert: "height: $0auto;", kind: "PROP", desc: "Element height" },
  { label: "min-height", insert: "min-height: $0100vh;", kind: "PROP", desc: "Minimum height" },
  { label: "margin", insert: "margin: $00 auto;", kind: "PROP", desc: "Outer spacing" },
  { label: "padding", insert: "padding: $016px 24px;", kind: "PROP", desc: "Inner spacing" },
  { label: "border", insert: "border: $01px solid #cbd5e1;", kind: "PROP", desc: "Element border" },
  { label: "border-radius", insert: "border-radius: $012px;", kind: "PROP", desc: "Rounded corners" },
  { label: "box-shadow", insert: "box-shadow: 0 12px 30px rgba(15, 23, 42, 0.14);", kind: "PROP", desc: "Drop shadow" },
  { label: "box-sizing", insert: "box-sizing: border-box;", kind: "PROP", desc: "Include padding in width" },
  { label: "position", insert: "position: $0relative;", kind: "PROP", desc: "Positioning scheme" },
  { label: "z-index", insert: "z-index: $010;", kind: "PROP", desc: "Stacking order" },
  { label: "overflow", insert: "overflow: $0hidden;", kind: "PROP", desc: "Overflow behavior" },
  { label: "object-fit", insert: "object-fit: $0cover;", kind: "PROP", desc: "Image/video fit" },
  { label: "cursor", insert: "cursor: pointer;", kind: "PROP", desc: "Pointer cursor" },
  { label: "opacity", insert: "opacity: $00.9;", kind: "PROP", desc: "Transparency" },
  { label: "transition", insert: "transition: all 0.2s ease;", kind: "PROP", desc: "Smooth transition" },
  { label: "transform", insert: "transform: $0translateY(-2px);", kind: "PROP", desc: "2D/3D transform" },
  { label: "backdrop-filter", insert: "backdrop-filter: blur(12px);", kind: "PROP", desc: "Glass blur effect" },
  { label: ":hover", insert: ":hover {\n  $0\n}", kind: "SNIP", desc: "Hover state" },
  { label: "@media", insert: "@media (max-width: 768px) {\n  $0\n}", kind: "SNIP", desc: "Responsive breakpoint" },
  { label: "@keyframes", insert: "@keyframes $0fadeIn {\n  from { opacity: 0; }\n  to { opacity: 1; }\n}", kind: "SNIP", desc: "CSS animation" },
];

const JS_COMMON = [
  { label: "console.log()", insert: "console.log($0);", kind: "FN", desc: "Print to console" },
  { label: "console.error()", insert: "console.error($0);", kind: "FN", desc: "Log error" },
  { label: "console.warn()", insert: "console.warn($0);", kind: "FN", desc: "Log warning" },
  { label: "const", insert: "const $0 = ;", kind: "KW", desc: "Block constant" },
  { label: "let", insert: "let $0 = ;", kind: "KW", desc: "Mutable variable" },
  { label: "function", insert: "function $0() {\n  \n}", kind: "SNIP", desc: "Named function" },
  { label: "arrow fn", insert: "const $0 = () => {\n  \n};", kind: "SNIP", desc: "Arrow function" },
  { label: "return", insert: "return $0;", kind: "KW", desc: "Return value" },
  { label: "if", insert: "if ($0) {\n  \n}", kind: "SNIP", desc: "If block" },
  { label: "else", insert: "else {\n  $0\n}", kind: "KW", desc: "Else block" },
  { label: "for", insert: "for (let i = 0; i < $0.length; i++) {\n  \n}", kind: "SNIP", desc: "Index for loop" },
  { label: "for...of", insert: "for (const item of $0) {\n  \n}", kind: "SNIP", desc: "Iterate array/set" },
  { label: "while", insert: "while ($0) {\n  \n}", kind: "KW", desc: "While loop" },
  { label: "switch", insert: "switch ($0) {\n  case 1:\n    break;\n  default:\n    break;\n}", kind: "SNIP", desc: "Switch statement" },
  { label: "try/catch", insert: "try {\n  $0\n} catch (err) {\n  console.error(err.message);\n}", kind: "SNIP", desc: "Error handling" },
  { label: "async function", insert: "async function $0() {\n  \n}", kind: "KW", desc: "Async function" },
  { label: "await", insert: "await $0", kind: "KW", desc: "Await Promise" },
  { label: "class", insert: "class $0 {\n  constructor() {\n    \n  }\n}", kind: "SNIP", desc: "ES6 class" },
  { label: "map()", insert: "map(($0) => )", kind: "FN", desc: "Transform array" },
  { label: "filter()", insert: "filter(($0) => )", kind: "FN", desc: "Filter array" },
  { label: "reduce()", insert: "reduce((acc, item) => acc + $0, 0)", kind: "FN", desc: "Reduce array" },
  { label: "forEach()", insert: "forEach(($0) => {\n  \n});", kind: "FN", desc: "Loop array items" },
  { label: "find()", insert: "find(($0) => )", kind: "FN", desc: "Find first match" },
  { label: "includes()", insert: "includes($0)", kind: "FN", desc: "Membership check" },
  { label: "push()", insert: "push($0);", kind: "FN", desc: "Append to array" },
  { label: "sort()", insert: "sort((a, b) => $0a - b)", kind: "FN", desc: "Sort array" },
  { label: "JSON.stringify()", insert: "JSON.stringify($0, null, 2)", kind: "FN", desc: "Object to JSON" },
  { label: "JSON.parse()", insert: "JSON.parse($0)", kind: "FN", desc: "JSON to object" },
  { label: "Object.keys()", insert: "Object.keys($0)", kind: "FN", desc: "Object keys array" },
  { label: "Object.values()", insert: "Object.values($0)", kind: "FN", desc: "Object values array" },
  { label: "Object.entries()", insert: "Object.entries($0)", kind: "FN", desc: "Key-value pairs" },
  { label: "Math.max()", insert: "Math.max($0)", kind: "FN", desc: "Maximum number" },
  { label: "Math.min()", insert: "Math.min($0)", kind: "FN", desc: "Minimum number" },
  { label: "Math.floor()", insert: "Math.floor($0)", kind: "FN", desc: "Round down" },
  { label: "Math.random()", insert: "Math.random()", kind: "FN", desc: "Random 0..1" },
  { label: "new Map()", insert: "new Map()", kind: "LIB", desc: "Key-value Map" },
  { label: "new Set()", insert: "new Set()", kind: "LIB", desc: "Unique Set" },
  { label: "Promise.all()", insert: "Promise.all([$0])", kind: "FN", desc: "Parallel promises" },
  { label: "setTimeout()", insert: "setTimeout(() => {\n  $0\n}, 1000);", kind: "FN", desc: "Delayed callback" },
];

const JS_WEB_DOM = [
  { label: "document.getElementById()", insert: "document.getElementById(\"$0\")", kind: "FN", desc: "Select by ID" },
  { label: "document.querySelector()", insert: "document.querySelector(\"$0\")", kind: "FN", desc: "Select CSS element" },
  { label: "document.querySelectorAll()", insert: "document.querySelectorAll(\"$0\")", kind: "FN", desc: "Select all matches" },
  { label: "document.createElement()", insert: "document.createElement(\"$0\")", kind: "FN", desc: "Create DOM element" },
  { label: "addEventListener()", insert: "addEventListener(\"$0click\", (e) => {\n  \n});", kind: "FN", desc: "Attach DOM event" },
  { label: "textContent", insert: "textContent = $0;", kind: "PROP", desc: "Set safe text" },
  { label: "innerHTML", insert: "innerHTML = `$0`;", kind: "PROP", desc: "Set HTML markup" },
  { label: "classList.toggle()", insert: "classList.toggle(\"$0\");", kind: "FN", desc: "Toggle CSS class" },
  { label: "classList.add()", insert: "classList.add(\"$0\");", kind: "FN", desc: "Add CSS class" },
  { label: "fetch()", insert: "fetch(\"$0\")\n  .then((res) => res.json())\n  .then((data) => console.log(data));", kind: "SNIP", desc: "HTTP request" },
  { label: "localStorage.setItem()", insert: "localStorage.setItem(\"$0\", value);", kind: "FN", desc: "Save local data" },
  { label: "localStorage.getItem()", insert: "localStorage.getItem(\"$0\")", kind: "FN", desc: "Read local data" },
  { label: "style.", insert: "style.$0", kind: "PROP", desc: "Inline element style" },
];

const SQL_BANK = [
  // Clauses & Keywords
  { label: "SELECT", insert: "SELECT $0\nFROM students;", kind: "KW", desc: "Query rows" },
  { label: "SELECT *", insert: "SELECT * FROM $0students;", kind: "SNIP", desc: "Select all columns" },
  { label: "FROM", insert: "FROM $0", kind: "KW", desc: "Target table" },
  { label: "WHERE", insert: "WHERE $0", kind: "KW", desc: "Filter condition" },
  { label: "AND", insert: "AND $0", kind: "KW", desc: "Combine filters" },
  { label: "OR", insert: "OR $0", kind: "KW", desc: "Either filter" },
  { label: "IN", insert: "IN ($0)", kind: "KW", desc: "Value in list" },
  { label: "BETWEEN", insert: "BETWEEN $0 AND ", kind: "KW", desc: "Range condition" },
  { label: "LIKE", insert: "LIKE '%$0%'", kind: "KW", desc: "Pattern match" },
  { label: "IS NULL", insert: "IS NULL", kind: "KW", desc: "Check null" },
  { label: "IS NOT NULL", insert: "IS NOT NULL", kind: "KW", desc: "Check non-null" },
  { label: "DISTINCT", insert: "DISTINCT $0", kind: "KW", desc: "Unique values" },
  { label: "AS", insert: "AS $0", kind: "KW", desc: "Column/table alias" },
  { label: "JOIN", insert: "JOIN $0 ON ", kind: "KW", desc: "Inner join" },
  { label: "LEFT JOIN", insert: "LEFT JOIN $0 ON ", kind: "KW", desc: "Left outer join" },
  { label: "GROUP BY", insert: "GROUP BY $0", kind: "KW", desc: "Group rows" },
  { label: "HAVING", insert: "HAVING $0", kind: "KW", desc: "Filter grouped rows" },
  { label: "ORDER BY", insert: "ORDER BY $0 DESC", kind: "KW", desc: "Sort results" },
  { label: "ASC", insert: "ASC", kind: "KW", desc: "Ascending sort" },
  { label: "DESC", insert: "DESC", kind: "KW", desc: "Descending sort" },
  { label: "LIMIT", insert: "LIMIT $010", kind: "KW", desc: "Cap result rows" },
  { label: "INSERT INTO", insert: "INSERT INTO $0students (id, name, department, year, cgpa)\nVALUES (6, 'New Student', 'CS & AI', 2, 8.8);", kind: "SNIP", desc: "Insert new row" },
  { label: "UPDATE", insert: "UPDATE $0students\nSET cgpa = 9.0\nWHERE id = 1;", kind: "SNIP", desc: "Update rows" },
  { label: "DELETE FROM", insert: "DELETE FROM $0students WHERE id = 6;", kind: "SNIP", desc: "Delete rows" },
  { label: "CREATE TABLE", insert: "CREATE TABLE $0notes (\n  id INTEGER PRIMARY KEY,\n  title TEXT NOT NULL\n);", kind: "SNIP", desc: "Create SQLite table" },
  { label: "WITH (CTE)", insert: "WITH cte AS (\n  SELECT * FROM $0students\n)\nSELECT * FROM cte;", kind: "SNIP", desc: "Common table expression" },
  { label: "CASE WHEN", insert: "CASE WHEN $0 THEN 'High' ELSE 'Normal' END", kind: "SNIP", desc: "Conditional column" },
  // Functions
  { label: "COUNT(*)", insert: "COUNT($0*)", kind: "FN", desc: "Count rows" },
  { label: "SUM()", insert: "SUM($0)", kind: "FN", desc: "Sum values" },
  { label: "AVG()", insert: "AVG($0)", kind: "FN", desc: "Average value" },
  { label: "MIN()", insert: "MIN($0)", kind: "FN", desc: "Minimum value" },
  { label: "MAX()", insert: "MAX($0)", kind: "FN", desc: "Maximum value" },
  { label: "ROUND()", insert: "ROUND($0, 2)", kind: "FN", desc: "Round decimal" },
  { label: "COALESCE()", insert: "COALESCE($0, 0)", kind: "FN", desc: "Fallback for NULL" },
  { label: "OVER (PARTITION)", insert: "OVER (PARTITION BY $0 ORDER BY score DESC)", kind: "SNIP", desc: "Window function" },
  // Real Pre-seeded SQLite Tables & Columns
  { label: "students", insert: "students", kind: "TBL", desc: "Table (id, name, department, year, cgpa)" },
  { label: "courses", insert: "courses", kind: "TBL", desc: "Table (code, title, credits, department)" },
  { label: "enrollments", insert: "enrollments", kind: "TBL", desc: "Table (student_id, course_code, grade, score)" },
  { label: "department", insert: "department", kind: "COL", desc: "Column (students, courses)" },
  { label: "cgpa", insert: "cgpa", kind: "COL", desc: "Column (students)" },
  { label: "student_id", insert: "student_id", kind: "COL", desc: "Column (enrollments)" },
  { label: "course_code", insert: "course_code", kind: "COL", desc: "Column (enrollments)" },
  { label: "score", insert: "score", kind: "COL", desc: "Column (enrollments)" },
  { label: "grade", insert: "grade", kind: "COL", desc: "Column (enrollments)" },
  { label: "credits", insert: "credits", kind: "COL", desc: "Column (courses)" },
];

const CPP_BANK = [
  { label: "#include <iostream>", insert: "#include <iostream>", kind: "LIB", desc: "I/O streams header" },
  { label: "#include <vector>", insert: "#include <vector>", kind: "LIB", desc: "Dynamic array header" },
  { label: "#include <algorithm>", insert: "#include <algorithm>", kind: "LIB", desc: "sort / min / max" },
  { label: "#include <unordered_map>", insert: "#include <unordered_map>", kind: "LIB", desc: "Hash map header" },
  { label: "#include <string>", insert: "#include <string>", kind: "LIB", desc: "String header" },
  { label: "#include <queue>", insert: "#include <queue>", kind: "LIB", desc: "Queue / priority_queue" },
  { label: "#include <stack>", insert: "#include <stack>", kind: "LIB", desc: "Stack header" },
  { label: "#include <set>", insert: "#include <set>", kind: "LIB", desc: "Ordered set header" },
  { label: "using namespace std;", insert: "using namespace std;", kind: "KW", desc: "Std namespace" },
  { label: "int main()", insert: "int main() {\n    $0\n    return 0;\n}", kind: "SNIP", desc: "Main entrypoint" },
  { label: "cout", insert: "cout << $0 << endl;", kind: "FN", desc: "Print to stdout" },
  { label: "std::cout", insert: "std::cout << $0 << \"\\n\";", kind: "FN", desc: "Print to stdout" },
  { label: "cin", insert: "cin >> $0;", kind: "FN", desc: "Read from stdin" },
  { label: "std::cin", insert: "std::cin >> $0;", kind: "FN", desc: "Read from stdin" },
  { label: "vector<int>", insert: "vector<int> $0;", kind: "LIB", desc: "Int vector" },
  { label: "string", insert: "string $0;", kind: "KW", desc: "C++ string" },
  { label: "unordered_map", insert: "unordered_map<int, int> $0;", kind: "LIB", desc: "Hash map" },
  { label: "map", insert: "map<int, int> $0;", kind: "LIB", desc: "Ordered map" },
  { label: "set", insert: "set<int> $0;", kind: "LIB", desc: "Ordered set" },
  { label: "pair", insert: "pair<int, int> $0;", kind: "LIB", desc: "Two-value pair" },
  { label: "push_back()", insert: "push_back($0);", kind: "FN", desc: "Append element" },
  { label: "emplace_back()", insert: "emplace_back($0);", kind: "FN", desc: "Construct in place" },
  { label: "sort()", insert: "sort($0.begin(), .end());", kind: "FN", desc: "Sort container" },
  { label: "reverse()", insert: "reverse($0.begin(), .end());", kind: "FN", desc: "Reverse container" },
  { label: "for (int i)", insert: "for (int i = 0; i < $0n; i++) {\n    \n}", kind: "SNIP", desc: "Classic for loop" },
  { label: "for (auto&)", insert: "for (auto& x : $0) {\n    \n}", kind: "SNIP", desc: "Range-based loop" },
  { label: "while", insert: "while ($0) {\n    \n}", kind: "KW", desc: "While loop" },
  { label: "if", insert: "if ($0) {\n    \n}", kind: "KW", desc: "If condition" },
  { label: "else", insert: "else {\n    $0\n}", kind: "KW", desc: "Else branch" },
  { label: "class", insert: "class $0 {\npublic:\n    \n};", kind: "SNIP", desc: "C++ class" },
  { label: "struct", insert: "struct $0 {\n    \n};", kind: "SNIP", desc: "C++ struct" },
  { label: "auto", insert: "auto $0 = ", kind: "KW", desc: "Type deduction" },
  { label: "const", insert: "const ", kind: "KW", desc: "Constant qualifier" },
  { label: "nullptr", insert: "nullptr", kind: "KW", desc: "Null pointer" },
  { label: "return", insert: "return $0;", kind: "KW", desc: "Return value" },
  { label: "endl", insert: "endl", kind: "KW", desc: "Newline + flush" },
  { label: "size()", insert: "size()", kind: "FN", desc: "Container size" },
  { label: "empty()", insert: "empty()", kind: "FN", desc: "Check empty" },
];

const C_BANK = [
  { label: "#include <stdio.h>", insert: "#include <stdio.h>", kind: "LIB", desc: "Standard I/O header" },
  { label: "#include <stdlib.h>", insert: "#include <stdlib.h>", kind: "LIB", desc: "Memory / utils header" },
  { label: "#include <string.h>", insert: "#include <string.h>", kind: "LIB", desc: "String utils header" },
  { label: "#include <math.h>", insert: "#include <math.h>", kind: "LIB", desc: "Math functions header" },
  { label: "#include <stdbool.h>", insert: "#include <stdbool.h>", kind: "LIB", desc: "bool / true / false" },
  { label: "int main(void)", insert: "int main(void) {\n    $0\n    return 0;\n}", kind: "SNIP", desc: "Main entrypoint" },
  { label: "printf()", insert: "printf(\"$0\\n\");", kind: "FN", desc: "Formatted output" },
  { label: "scanf()", insert: "scanf(\"%d\", &$0);", kind: "FN", desc: "Formatted input" },
  { label: "fgets()", insert: "fgets($0, sizeof(), stdin);", kind: "FN", desc: "Safe line input" },
  { label: "puts()", insert: "puts(\"$0\");", kind: "FN", desc: "Print line string" },
  { label: "malloc()", insert: "malloc($0 * sizeof(int))", kind: "FN", desc: "Allocate heap memory" },
  { label: "calloc()", insert: "calloc($0, sizeof(int))", kind: "FN", desc: "Zeroed heap memory" },
  { label: "realloc()", insert: "realloc($0, )", kind: "FN", desc: "Resize heap block" },
  { label: "free()", insert: "free($0);", kind: "FN", desc: "Release heap memory" },
  { label: "sizeof()", insert: "sizeof($0)", kind: "KW", desc: "Byte size of type" },
  { label: "strlen()", insert: "strlen($0)", kind: "FN", desc: "String length" },
  { label: "strcpy()", insert: "strcpy($0, );", kind: "FN", desc: "Copy string" },
  { label: "strcmp()", insert: "strcmp($0, )", kind: "FN", desc: "Compare strings" },
  { label: "for", insert: "for (int i = 0; i < $0n; i++) {\n    \n}", kind: "SNIP", desc: "For loop" },
  { label: "while", insert: "while ($0) {\n    \n}", kind: "KW", desc: "While loop" },
  { label: "do while", insert: "do {\n    $0\n} while ();", kind: "SNIP", desc: "Do-while loop" },
  { label: "if", insert: "if ($0) {\n    \n}", kind: "KW", desc: "If condition" },
  { label: "else", insert: "else {\n    $0\n}", kind: "KW", desc: "Else branch" },
  { label: "switch", insert: "switch ($0) {\n    case 1:\n        break;\n    default:\n        break;\n}", kind: "SNIP", desc: "Switch statement" },
  { label: "struct", insert: "struct $0 {\n    \n};", kind: "SNIP", desc: "Define struct" },
  { label: "typedef struct", insert: "typedef struct {\n    $0\n} Name;", kind: "SNIP", desc: "Struct alias" },
  { label: "const", insert: "const ", kind: "KW", desc: "Constant variable" },
  { label: "NULL", insert: "NULL", kind: "KW", desc: "Null pointer" },
  { label: "return", insert: "return $0;", kind: "KW", desc: "Return value" },
  { label: "void", insert: "void ", kind: "KW", desc: "No return type" },
  { label: "char", insert: "char ", kind: "KW", desc: "Character type" },
  { label: "double", insert: "double ", kind: "KW", desc: "Double precision" },
];

const JAVA_BANK = [
  { label: "public class", insert: "public class Main {\n    public static void main(String[] args) {\n        $0\n    }\n}", kind: "SNIP", desc: "Java main class" },
  { label: "System.out.println()", insert: "System.out.println($0);", kind: "FN", desc: "Print line" },
  { label: "System.out.print()", insert: "System.out.print($0);", kind: "FN", desc: "Print inline" },
  { label: "Scanner", insert: "Scanner sc = new Scanner(System.in);", kind: "LIB", desc: "Read stdin" },
  { label: "ArrayList", insert: "ArrayList<Integer> $0 = new ArrayList<>();", kind: "LIB", desc: "Dynamic list" },
  { label: "HashMap", insert: "HashMap<Integer, Integer> $0 = new HashMap<>();", kind: "LIB", desc: "Key-value hash map" },
  { label: "HashSet", insert: "HashSet<Integer> $0 = new HashSet<>();", kind: "LIB", desc: "Unique hash set" },
  { label: "StringBuilder", insert: "StringBuilder sb = new StringBuilder();", kind: "LIB", desc: "Mutable string" },
  { label: "Arrays.sort()", insert: "Arrays.sort($0);", kind: "FN", desc: "Sort array" },
  { label: "Collections.sort()", insert: "Collections.sort($0);", kind: "FN", desc: "Sort list" },
  { label: "Math.max()", insert: "Math.max($0, )", kind: "FN", desc: "Maximum value" },
  { label: "Math.min()", insert: "Math.min($0, )", kind: "FN", desc: "Minimum value" },
  { label: "Integer.parseInt()", insert: "Integer.parseInt($0)", kind: "FN", desc: "String to int" },
  { label: "import java.util.*;", insert: "import java.util.*;", kind: "LIB", desc: "Import Java utils" },
  { label: "for", insert: "for (int i = 0; i < $0n; i++) {\n    \n}", kind: "SNIP", desc: "For loop" },
  { label: "for each", insert: "for (int x : $0) {\n    \n}", kind: "SNIP", desc: "Enhanced for loop" },
  { label: "while", insert: "while ($0) {\n    \n}", kind: "KW", desc: "While loop" },
  { label: "if", insert: "if ($0) {\n    \n}", kind: "KW", desc: "If condition" },
  { label: "else", insert: "else {\n    $0\n}", kind: "KW", desc: "Else branch" },
  { label: "try/catch", insert: "try {\n    $0\n} catch (Exception e) {\n    System.out.println(e.getMessage());\n}", kind: "SNIP", desc: "Exception handling" },
  { label: "public", insert: "public ", kind: "KW", desc: "Public modifier" },
  { label: "private", insert: "private ", kind: "KW", desc: "Private modifier" },
  { label: "static", insert: "static ", kind: "KW", desc: "Static member" },
  { label: "void", insert: "void ", kind: "KW", desc: "No return value" },
  { label: "return", insert: "return $0;", kind: "KW", desc: "Return statement" },
  { label: "String", insert: "String ", kind: "KW", desc: "String type" },
  { label: "boolean", insert: "boolean ", kind: "KW", desc: "Boolean type" },
];

export const LANGUAGE_BANKS = {
  python310: { label: "Python 3.10", items: PYTHON_COMMON },
  "python39-ml": { label: "Python 3.9 (ML)", items: [...PYTHON_ML_EXTRA, ...PYTHON_COMMON] },
  html: { label: "HTML5", items: HTML_BANK },
  css: { label: "CSS3", items: CSS_BANK },
  javascript: { label: "JavaScript", items: JS_COMMON },
  "javascript-web": { label: "JavaScript (Web)", items: [...JS_WEB_DOM, ...JS_COMMON] },
  sql: { label: "SQL (SQLite)", items: SQL_BANK },
  cpp: { label: "C++17", items: CPP_BANK },
  c: { label: "C (gcc)", items: C_BANK },
  java: { label: "Java", items: JAVA_BANK },
};

const ALIAS_MAP = {
  python: "python310",
  py: "python310",
  python3: "python310",
  "python3.10": "python310",
  "python3.9": "python39-ml",
  ml: "python39-ml",
  js: "javascript",
  node: "javascript",
  "c++": "cpp",
  "g++": "cpp",
  gcc: "c",
  sqlite: "sql",
};

export function normalizeSuggestionLang(raw) {
  const key = String(raw || "python310").trim().toLowerCase();
  const mapped = ALIAS_MAP[key] || key;
  return LANGUAGE_BANKS[mapped] ? mapped : "python310";
}

function getTokenPattern(lang) {
  if (lang === "html") return /[<a-zA-Z0-9_-]+$/;
  if (lang === "css") return /[@:a-zA-Z0-9-]+$/;
  if (lang === "cpp") return /[#a-zA-Z0-9_:]+$/;
  if (lang === "c") return /[#a-zA-Z0-9_]+$/;
  return /[a-zA-Z_][a-zA-Z0-9_.]*$/;
}

export function getCurrentToken(text, caretIndex, rawLang) {
  const lang = normalizeSuggestionLang(rawLang);
  const before = String(text || "").slice(0, Math.max(0, caretIndex));
  const match = before.match(getTokenPattern(lang));
  if (!match) {
    return { token: "", start: caretIndex };
  }
  return { token: match[0], start: caretIndex - match[0].length };
}

function extractBufferIdentifiers(text, existingLower, currentTokenLower) {
  const counts = new Set();
  const re = /\b[a-zA-Z_][a-zA-Z0-9_]{2,28}\b/g;
  const src = String(text || "").slice(0, 12000);
  let m;
  while ((m = re.exec(src)) !== null && counts.size < 40) {
    const word = m[0];
    const lower = word.toLowerCase();
    if (lower === currentTokenLower) continue;
    if (existingLower.has(lower)) continue;
    counts.add(word);
  }
  return Array.from(counts).map((word) => ({
    label: word,
    insert: word,
    kind: "VAR",
    desc: "In this file",
  }));
}

/**
 * Returns strictly language-isolated autocomplete suggestions for the current cursor.
 */
export function getSuggestionsForCursor(text, caretIndex, rawLang, forceOpen = false) {
  const lang = normalizeSuggestionLang(rawLang);
  const bank = LANGUAGE_BANKS[lang];
  const { token, start } = getCurrentToken(text, caretIndex, lang);
  const q = token.toLowerCase();

  // Avoid noisy popups on empty text unless manually triggered with Ctrl+Space
  if (!forceOpen && q.length === 0) {
    return { langLabel: bank.label, token, start, items: [] };
  }
  // For HTML allow single '<', CSS allow '@' or ':', C/C++ allow '#', otherwise wait for 1+ char
  if (!forceOpen && q.length < 1) {
    return { langLabel: bank.label, token, start, items: [] };
  }

  const existingLower = new Set(bank.items.map((it) => it.label.toLowerCase()));
  const localVars = q.length >= 2 ? extractBufferIdentifiers(text, existingLower, q) : [];
  const pool = [...bank.items, ...localVars];

  let scored;
  if (!q) {
    scored = pool.slice(0, 8).map((item) => ({ item, score: 1 }));
  } else {
    scored = [];
    for (const item of pool) {
      const lbl = item.label.toLowerCase();
      const ins = item.insert.toLowerCase();
      // Skip exact completed single-word matches unless user pressed Ctrl+Space
      if (!forceOpen && lbl === q && !item.insert.includes("$0")) continue;
      if (lbl.startsWith(q)) {
        scored.push({ item, score: 100 - lbl.length });
      } else if (ins.startsWith(q)) {
        scored.push({ item, score: 80 - lbl.length });
      } else if (lbl.includes(q)) {
        scored.push({ item, score: 45 - lbl.length });
      }
    }
    scored.sort((a, b) => b.score - a.score);
  }

  return {
    langLabel: bank.label,
    token,
    start,
    items: scored.slice(0, 8).map((s) => s.item),
  };
}

/**
 * Replaces the active token with the chosen suggestion and returns { nextValue, nextCaret }.
 */
export function applySuggestion(text, tokenStart, caretIndex, item) {
  const before = String(text || "").slice(0, tokenStart);
  const after = String(text || "").slice(caretIndex);
  const rawInsert = item.insert;
  const cursorMarker = rawInsert.indexOf("$0");
  const cleanInsert = cursorMarker >= 0 ? rawInsert.replace("$0", "") : rawInsert;
  const nextCaret = tokenStart + (cursorMarker >= 0 ? cursorMarker : cleanInsert.length);
  return {
    nextValue: before + cleanInsert + after,
    nextCaret,
  };
}
