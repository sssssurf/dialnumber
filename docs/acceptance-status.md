# Acceptance status

Updated on 2026-12-08 for version 0.13.2.

The organizer rejected November formal acceptance because formatting a valid
number nationally and parsing it again could change its identity or produce an
invalid international number. Version 0.13.1 addressed that finding after the
November snapshot. Version 0.13.2 adds continuous checks across all numbering
regions and preserves national round trips with long extensions. See
[the review and repair record](十一月验收.md).

The November 27 update requires moonc 1.0.0-rc1 or newer. Review will take place
in the first week of December and use the November 30, 23:59 GitHub snapshot.
Approved applicants keep their work on GitHub without filing another form.
The current compiler and verification evidence is in 十一月验收.md.

- Application review: passed, as confirmed by the participant's organizer email.
- Formal acceptance of the October 0.8.1 submission: **rejected**. The organizer
  reported missing national-prefix transforms, skipped national round trips,
  repeat-count overflow and RFC3966 compatibility defects.
- Versions 0.9.0, 0.10.0 and 0.11.0 record work after the October deadline.
  Version 0.11.0 separates URI resolution from human-input normalization and
  exercises three round trips for all 1,132 plan examples.
- The 0.13.0 engineering record in acceptance-results.json covers four targets
  with 799 tests per target. The report records generator, integrity, example,
  documentation, benchmark and package checks.
- Publication, registry dependency and example output are recorded in
  published-consumer-results.json for the current version.
- Current acceptance workflow: maintain the public repository for review after
  application approval. Historical October rejection is retained; no later
  organizer approval is inferred from engineering checks or the general guide.

The current reference coverage has 134 original Google Java scenarios, including
119 phone workflows, three rejected inputs, six comparisons and six typing traces; 2,299 JavaScript
inputs and six typing traces; and 1,872 independent capture cases across all
32 transform plans. The corpus integrity check uses two passing controls and
seven corruptions that must fail for their specific integrity error.

The JavaScript corpus retains 15 differing cases / 28 fields. The CA local-only
UAN possibility difference is an explicit choice to follow original Google Java
IS_POSSIBLE_LOCAL_ONLY semantics; its validity, region and type have no exceptions.

Read [完整复核.md](完整复核.md) for current findings, coverage and scope.
[正式验收修正说明.md](正式验收修正说明.md) describes the earlier 0.9.0 repair.
Earlier engineering results are retained under docs/history; successful build
and smoke checks did not prove the then-missing core behavior. The original
October deadline was 2026-10-31.
