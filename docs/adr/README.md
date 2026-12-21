# Architecture Decision Records

Long-lived architecture decisions for LiveMemory live in this folder. This is the
source of truth for decisions that are hard to reverse, surprising without
context, and the result of a real trade-off.

## When to add an ADR

Add an ADR when all three are true:

1. Changing the decision later would be costly.
2. A future reader would wonder why the system is shaped this way.
3. There were genuine alternatives and we picked one for specific reasons.

Skip reversible, obvious, or low-stakes choices. Day-to-day product and delivery
notes still go to Notion; ADRs capture the durable *why* of architecture.

## Numbering and naming

- Files are `NNNN-slug.md` (four-digit number, kebab-case slug).
- Scan this folder for the highest number and increment by one.
- Titles are short and decision-shaped (what we chose), not tickets or dates.

## Language

Write every ADR in **English** only (same rule as all repo artifacts).

## Template

Keep ADRs lean. Prefer:

```md
# Title of the decision

## Context

Why a decision was needed.

## Decision

What we chose.

## Consequences

What follows (including trade-offs).
```

Optional: list considered options only when the rejected alternatives are worth
remembering.

## Related

- Domain doc guidance: [`docs/agents/domain.md`](../agents/domain.md)
- Product / delivery memory (Notion): [Engineering & Delivery](https://www.notion.so/3f602994851f814e8383d9631b65a8bf)
- Tech audit that flagged the ADR gap: [`docs/engineering/AUDIT_SUMMARY.md`](../engineering/AUDIT_SUMMARY.md) (2026-12-20, Phase C)
