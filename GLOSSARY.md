# Live Memory

The log a person keeps of concerts they went to, or plan to go to.

## Language

**Event**:
A single night or a festival that holds **Concerts**.
_Avoid_: show, gig

**Concert**:
One artist appearance inside an **Event**.
_Avoid_: set, performance, log entry

**Bill**:
The **Concerts** on an **Event**.
_Avoid_: lineup, schedule, setlist

**Attendance**:
Whether the signed-in person is going to a **Concert**, went, or missed it.
_Avoid_: RSVP, check-in

**Place**:
The city of an **Event** or **Concert**.
_Avoid_: venue, location

**Stage**:
The named room of a **Concert** on an **Event**.
_Avoid_: Scene, venue

**Concert identity**:
The artist, date, clock, and **Stage** that make two **Concert** rows the same appearance. **Place** decides whether that match can attach.
_Avoid_: duplicate, collision, match
