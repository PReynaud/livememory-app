# Repo `docs/adr/` as architecture source of truth

## Context

The 2026-12-20 technical audit ([`docs/engineering/AUDIT_SUMMARY.md`](../engineering/AUDIT_SUMMARY.md), Phase C / item on ADR vs Notion-only) confirmed that agents already expect Architecture Decision Records under `docs/adr/` (`docs/agents/domain.md`), but the folder was missing. Product and delivery decisions were logged in Notion ([Engineering & Delivery](https://www.notion.so/3f602994851f814e8383d9631b65a8bf)), which is good for shipping notes and status but is a weak sole SoT for long-lived architecture: it is outside the repo, easy for agents to miss, and not versioned with code reviews.

Alternatives considered: keep Notion as the only architectural memory, or start a lean ADR folder in the repo and keep Notion for product/delivery logging.

## Decision

Use **`docs/adr/` in this repository** as the source of truth for long-lived architecture decisions. Notion remains the product and delivery decision log; it does not replace ADRs for durable architectural *why*.

## Consequences

- New hard-to-reverse architecture choices get a numbered ADR in English under `docs/adr/`.
- Agents and reviewers read `docs/adr/` (and `docs/agents/domain.md`) before changing architectural shape.
- Notion Engineering entries can link to an ADR when a shipped change rests on one; do not duplicate the full ADR into Notion.
- Closing the audit gap: Phase C “Start ADR folder **or** document Notion as sole SoT” is resolved by choosing the ADR folder.
