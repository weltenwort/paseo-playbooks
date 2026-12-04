# Provider fallback on pace holds

## Status

Accepted

## Context

A step's primary provider can be below its quota cap and still have insufficient
headroom under the pace allowance. Waiting can leave other subscribed providers idle.

## Decision

Use playbook `pacing: { on_hold: fallback }` to allow a ready agent step to use
the first eligible alternate in its existing fallback chain on a pace or
headroom hold for its primary. `role.pacing: { on_hold: wait }` overrides it for
one step. The default is `wait`. Explicit model selections take precedence.

## Consequences

The fallback start competes for the alternate provider's headroom as one step.
The rest of the run keeps its normal provider demand. The alternate's estimate
is reserved during creation, and the running attempt is accounted for against
its actual provider. History records the switch when the attempt starts.
