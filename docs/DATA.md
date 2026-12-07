# Directory data and contact research

The v3 handoff supplies 30 startups, 63 founders, 55 background summaries, 143 source records, 40 structured facts, 68 contact records, and 63 founder research queues. The combined PostgreSQL directory has 34 companies, 70 founders, 200 source records across 80 URLs, and 87 contact records. The application imports the required v3 files from `data/directory-v3/`. Fictional candidate fixtures live under `apps/api/test/fixtures/`. [v3 inventory](../data/directory-v3/quality_report.json), [Earlier discovery manifest](../data/contact-discovery.json)

Run `npm run audit:data` to validate records, source associations, address status, and matching configuration without a database. This audit reports pre-import inventory counts from the source packs themselves, not the final combined totals below, which only exist after `npm run seed` writes the merge into PostgreSQL. Apply migrations and run `npm run seed` against the intended PostgreSQL database. The transaction uses stable pack IDs, canonical domains, and founder identities. The local upgrade preserved 256 existing stable IDs. The repeat import preserved 304 stable company, founder, source, and contact IDs and 25 address-specific routing observations, including observations carried forward from the earlier import. Private account records and fictional test profiles are outside the directory import.

## Follow-up research

On 6 December 2026 I checked official company pages for ten founders across Appsmith, Zepto, GroMo, Sarvam AI, and Frappe. Follow-up sources establish Zepto’s Bengaluru operation and Mumbai registration, GroMo’s Gurugram operation, and Frappe’s Mumbai office. The founder reviews record which pages I read and what I found. Role titles remain source-reported. [Zepto filing](https://investors.zepto.com/documents/Zepto%20Limited%20-%20UDRHP-I.pdf#page=3), [GroMo support](https://gromo.in/blog/gromo-support/), [Frappe office](https://frappe.io/contact)

- The v3 pack adds five individual professional address publications. Four are historical and one has an unknown publication date. The combined directory has six individual publications, including the Frappe incubator route, and ten shared inboxes. [v3 contact research log](../data/directory-v3/contact_research_log.json), [Frappe incubator terms](https://frappe.io/incubator/terms)
- Appsmith, GroMo, and Sarvam AI publish shared support addresses. The supplied pack records shared inboxes for ZOKO, smallcase, and DrDroid. BrowserStack and Decentro keep their original support records. [Appsmith support](https://docs.appsmith.com/product/support), [GroMo terms](https://gromo.in/term-condition), [Sarvam API support](https://docs.sarvam.ai/api/getting-started/help)

The v3 follow-up recorded six source reviews for four queued founders. Appsmith's careers page did not reconfirm two older individual addresses. The SuperKalam team and recruiting pages established professional context and a shared hiring route, and yielded no individual address for Lakshay Nagpal. IIT Kanpur pages use different surnames in related OkCredit records. The founder's stable directory identifier remains in use, and disputed background claims are withheld. I reviewed five udaan education and employment facts for matching. The remaining 35 facts are displayed as source-reported. [Follow-up data](../data/v3-research.json), [Appsmith careers](https://www.appsmith.com/careers), [SuperKalam team](https://superkalam.com/), [SuperKalam hiring](https://www.ycombinator.com/companies/superkalam/jobs), [IIT Kanpur profile](https://www.iitk.ac.in/dora/profile/Mr-Harsh-Pokharna), [IIT Kanpur startup directory](https://www.ecelliitk.org/iitk-startups/index.html), [udaan founder profiles](https://udaan.com/about-us)

The current directory has eight founder profiles with no background summary and 64 with no individual contact route. The PostgreSQL report found zero duplicate addresses, duplicate founder identities, or invalid contact relationships. Open **Directory research** to distinguish the v3 pack totals from the combined directory.

Check the publication context before adding a professional address. Record its source and review date. Use the explicit unavailable status when research yields no address. The database marks every contact as non-sendable. Contact verification uses DNS and separately sourced mailbox evidence.

## Record contact and founder evidence

Store reviewed records in the same schema as [the discovery manifest](../data/contact-discovery.json). Choose `published_individual`, `published_shared`, `documented_pattern`, or `unavailable`. Include the company ID or domain, founder ID or name when applicable, publication URL, reviewed date, source method, and supporting statement. For an address observed on a page, the statement must identify the full address and the stated use. Credit the page to its publisher or directory. For a naming convention, use a company-published source and an explicit supported format. An inferred candidate retains that classification through every DNS check.

Validate the manifest before importing it. The default command validates its structure without changing the database. Add `--apply` to check associations and write the records in one transaction.

```sh
npm run contacts:discover -- --file=data/contact-discovery.json
npm run contacts:discover -- --file=data/contact-discovery.json --apply
```

Use stable keys for repeat imports. Add independently verified or rejected mailbox evidence only when an independent published result identifies the exact address and includes a date, source, and finding. The current data has no such observations.

## Check routing

Run `npm run contacts:dns` against the intended database to record routing observations. The v3 import preserved ten historical failures across seven domains. A retry on 6 December 2026 found MX records for all seven, and the combined checks found MX records for all 16 published contact records across 12 domains. The command checks NXDOMAIN, null MX, mixed MX results, and A or AAAA fallback with bounded DNS queries. Mailbox evidence remains unknown for all 16 addresses. [Supplied DNS observations](../data/directory-v3/dns_verification_history.json), [SMTP routing](https://www.rfc-editor.org/rfc/rfc5321.html#section-5), [Null MX](https://www.rfc-editor.org/rfc/rfc7505.html)

Use `npm run report:data` to generate the quality and research report from PostgreSQL. Open **Directory research** for the same report in the app. The report counts prospective duplicate addresses and candidate-level coverage separately.

## Cost model

The combined directory has six published individual routes across 70 founder profiles, about 8.6%. The v3 pack reports five across 63 founders, about 7.9%, and records research duration as unknown. Two earlier focused batches covered ten founders in 80 seconds and yielded one individual route. At ₹300 per hour the earlier observations project to about ₹667 for 1,000 similarly shortlisted founders. That estimate excludes initial sourcing, dead ends, and deeper background review. [v3 cost report](../data/directory-v3/research_cost_report.json), [Timing observations](../data/research-effort.json)

The v3 scenarios assume two, five, or ten minutes per founder at ₹300 per hour, yielding ₹10,000, ₹25,000, or ₹50,000 in labour per 1,000 founders. Earlier planning used a two-to-six-minute range. Direct paid discovery and DNS software spend was ₹0. The scenarios exclude infrastructure and general AI costs. A cost per independently verified mailbox is unavailable.

For a larger sample, time independent batches by industry and source type. Review official company and founder resources first, group routing lookups by domain, and recheck source dates before using the records. Track yield for published and inferred addresses separately and review role discrepancies by hand.
