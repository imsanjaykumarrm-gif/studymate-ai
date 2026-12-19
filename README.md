# StudyMate AI

Build a modern, responsive web app prototype called "Smart Study Material AI" for school and college students. Use an indigo/blue primary colour, white rounded cards, simple icons, and a light/dark mode toggle. Make it clickable with sample (fake) data so every screen can be visited. Create these pages:

1. LOGIN: logo, email, password, Login button, Create account link. Login goes to the next page.

2. PERSONAL DETAILS: Student Name, Date of Birth, "Are you a student?" Yes/No. If Yes, show School or College choice, then School Name / College Name. Continue button.

3. DASHBOARD: Subject Name (example: Data Structures and Algorithms), Course (CSE, ECE), Degree (BE), and an Upload Syllabus/PDF area. For school students show Class and Board instead of Course and Degree. "Generate Study Material" button. Also a "My Subjects" section with saved subject cards and an exam countdown card.

4. Sidebar navigation with these pages:
   a. Previous Year Question Papers: papers listed by year with View/Download buttons and an "Upload a paper" button.
   b. Important Topics: topic cards with High/Medium/Low priority tags and an "Ask AI" button.
   c. Study Guide: high-priority topics first, short explanations, "Completed" checkboxes, progress bar.
   d. AI Chat: chat bubbles, message box, quick buttons (Summarize syllabus, Explain first topic, Give important questions), a note "Answers are based on your uploaded syllabus", and a saved chat history list.
   e. Quiz: multiple-choice questions with a score summary.
   f. Flashcards: flip cards for each important topic.
   g. Progress: charts for topics completed, quiz scores, and weak topics.

Keep the top bar consistent and show the student's name and current subject.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/d9cea499-3686-4494-98fc-943ab996de31).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
