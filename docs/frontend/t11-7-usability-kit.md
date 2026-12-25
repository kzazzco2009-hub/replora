# T11.7 usability session kit

> Since the decision of 2026-12-25 these sessions are **T19.9**, required before go-live (was T11.7).

Goal (`testing.md` T11.7, plan P11.5): at least 3 people, Arabic and English users, reconcile two files without help. Target: task success of 90 % or more.

**The arithmetic:** with 3 to 9 people, one failure is already below 90 % (8 of 9 is 89 %). So every participant must succeed, or there must be at least 10.

## Before the sessions
- At least one Arabic-language and one English-language participant, who did not build the product.
- A running Replora and one test account per participant, signed in, in their language, on Home.
- `orders.csv` and `payments.csv` from `frontend/e2e/fixtures/` on their device. Never use their real files.
- The repo is public: record participants as P1, P2, P3. No names, emails, employers, recordings or screenshots of faces.

## Script
Read it as written.

English:
> We are testing the app, not you. There are no wrong answers. Please say what you are thinking as you go. I will not help or answer questions about the app until you finish. You can stop at any time.
>
> You have a list of orders and a list of payments. Use this app to find which orders do not match the payments, and tell me what you found.

العربية:
> نحن نختبر التطبيق ولا نختبرك أنت. لا توجد إجابات خاطئة. من فضلك قل ما تفكر فيه أثناء العمل. لن أساعدك ولن أجيب عن أسئلة حول التطبيق حتى تنتهي. يمكنك التوقف في أي وقت.
>
> لديك قائمة طلبات وقائمة دفعات. استخدم هذا التطبيق لتعرف أي الطلبات لا تتطابق مع الدفعات، ثم أخبرني بما وجدت.

## Success
Success means all of these, with no help:
- a run finished from the two files,
- the participant opened its results,
- they correctly say that O-2 has a different amount, O-4 has no payment and O-5 is a payment with no order.

Any hint from the moderator counts as a failure. Stop after 15 minutes (also a failure).

## After the task
1. What was hardest? / ما أصعب جزء؟
2. Was there anything you did not understand? / هل هناك شيء لم تفهمه؟
3. Would you trust this result? Why? / هل تثق في هذه النتيجة؟ ولماذا؟

## Record
```
Participant: P_   Language: en / ar   Device:   Date:   Build (commit):
Success: yes / no        Time:
Where they hesitated or went wrong (screen — what happened — severity high / medium / low):
Their words:
```

## Summary (fill after the sessions)
| Participant | Language | Success | Time | Issues |
|---|---|---|---|---|
| P1 | | | | |
| P2 | | | | |
| P3 | | | | |

Success rate: _ of _ (_ %). Log the issues in `session_log.md`, fix them (P11.5), and retest the ones that caused a failure.
