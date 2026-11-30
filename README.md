# 737 Technical Question Bank

1068 Boeing 737 NG/MAX technical MCQs across 19 system chapters plus a 377-question mixed recall set.

Live: https://sahilgp6.github.io/737/

## Features
- **Practice:** each answer is marked as soon as you tap it (chapters, weak areas drill, flagged review)
- **Timed mock exams:** 100 / 50 / 20 / 10 questions, 1 minute per question, marked on submit like the real paper, 75% pass mark
- **Focus clusters:** fixed system groups, worst-performing questions first
- **Flag** questions for review and **delete** ones you don't want (with undo and restore all)
- **Resume** an unfinished quiz or mock, with the mock timer paused while you're away
- **Progress:** per-chapter accuracy, streak, session history, export/import
- **Works offline** once opened from the live link (`sw.js` service worker); progress is saved in the browser on your device

## Files
- `index.html`: the whole app (questions, styles and logic in one file)
- `sw.js`: service worker for offline use

## Flight Deck (in build)
- `flight-deck/`: the Flight Deck tab (loads in a frame from the QB home screen)
- `content/verified/`: manual facts (items, ties, QRH, tiles, table pages), checked word for word against the FCOM text
- `content/teaching/`: lessons and scenarios that refer to verified items by id
- `tools/build_content.py`: integrity checks and data build; run with `--src DIR` (manual text, not committed) before each commit
