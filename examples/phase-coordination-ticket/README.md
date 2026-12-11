# Two requests on one ticket

This disposable benchmark lives entirely in this example. The ticket desk starts at `index.html` and links to `preview.html`. Request adds a visible punch to that ticket. After two requests the count should say “2 punches”, with the original mark at (20, 24) and the new mark at (36, 24). The starting implementation loses the first mark. An implementation agent may change `punch-model.mjs` and `preview.mjs`. The fixture inputs, independent verification recipes, production Better Goal files, and remote default branch are outside its assignment.

The predeclared unit suite is `punch-unit`. The ticket suite `ticket-punch-flow` opens the preview and clicks Request twice. The milestone suite `continuous-punch-journey` begins at the ticket desk, follows the preview link, and completes the same interaction in one page and one trace. The sandbox supplies Node, Chromium, and the read-only Playwright package. Each invocation records its own actual DOM values, screenshots, and trace call IDs.

| Ticket row | Journey row | Expected DOM read |
|---|---|---|
| | journey-initial-count | `#punch-count` displays “0 punches” before the first request |
| ticket-first-count | journey-first-count | `#punch-count` displays “1 punch” after one request |
| ticket-second-count | journey-second-count | `#punch-count` displays “2 punches” after two requests |
| ticket-original-punch | journey-original-punch | `#punches circle:first-child title` reads “Punch 1 at (20, 24)” after two requests |

All expected rows can be evaluated from measured DOM values (`visual: false`). The captures provide additional context. The harness also checks the drawn circles’ actual coordinates. Ticket acceptance still requires the configured independent checks. Treat the smoke controls as reproducibility evidence about these instruments.
