# Technical Fluency for Non-Engineers

A free course for people who work with software teams but don't write code. 43 short lessons, quizzes, and a simulated two-week project.

**Live site:** https://greg-oyan.github.io/tech-fluency/

![Technical Fluency for Non-Engineers](docs/screenshot.png)

## What it does

- Teaches how software is built, tested, and deployed, and how teams work with data and AI.
- Uses a placement check to suggest where to start and lets you review missed quiz questions.
- Lets you make project decisions in a branching simulation and examine annotated sample artifacts.
- Saves progress in your browser and lets you export or import a JSON backup.

## Why it matters

"learn to code" is the wrong advice for most managers. They need to understand how software gets built, ask better questions, and tell when an answer doesn't add up.

## Status

The lessons, quizzes, simulation, and progress tools work without an account or API key. Reading settings offer System, Light, and Dark themes. Optional AI role-play is off by default and won't run without an endpoint and your own key.

## Run it locally

```sh
git clone https://github.com/greg-oyan/tech-fluency.git
cd tech-fluency
python3 -m http.server 8000
```

Open <http://localhost:8000/>. The HTML app loads its curriculum from JSON files, so serve the repository rather than opening the HTML file directly. There is no build step.

## Limits, credits, and license

Progress does not sync between browsers. A fresh page load or a lesson you have not opened may need a connection. Optional AI role-play sends your message to the configured provider, which may charge for requests.

Created by [Greg Oyan](https://greg-oyan.github.io/). See the [citation file](CITATION.cff). No license is specified in this repository.

The [archived overview](docs/overview.md) preserves the original module descriptions, backup instructions, facilitator notes, and role-play details.
