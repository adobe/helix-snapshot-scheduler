## [1.6.4](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.6.3...v1.6.4) (2026-12-15)


### Bug Fixes

* use api.aem.live for scheduled publishing on source bus sites ([7324de9](https://github.com/adobe/helix-snapshot-scheduler/commit/7324de9b740d33934b68b55ce4350202b0a37093))
* use the Helix 6 API host for source bus sites ([a566684](https://github.com/adobe/helix-snapshot-scheduler/commit/a566684e233f9b5d53035254e881fdeab8bebd6c))

## [1.6.3](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.6.2...v1.6.3) (2026-11-12)


### Bug Fixes

* isolate scheduled publish failures per queue message ([bf53676](https://github.com/adobe/helix-snapshot-scheduler/commit/bf536760e1697e52c6a020a2e201514b62621532))

## [1.6.2](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.6.1...v1.6.2) (2026-09-16)


### Bug Fixes

* tolerate async audit-log propagation in schedule intent verification ([bfbde25](https://github.com/adobe/helix-snapshot-scheduler/commit/bfbde25425df6f9237990abea1a559c0954a3d40))
* tolerate async audit-log propagation in schedule intent verification ([9258c12](https://github.com/adobe/helix-snapshot-scheduler/commit/9258c12e66b70aaae732eeb4b21fbe0d3ed8b547))

## [1.6.1](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.6.0...v1.6.1) (2026-07-07)


### Bug Fixes

* add console errors for easier debugging ([88f0771](https://github.com/adobe/helix-snapshot-scheduler/commit/88f0771a9086e4b9ce0131d0d77b076714074e56))
* aem-agentic-plugins token processing ([e525078](https://github.com/adobe/helix-snapshot-scheduler/commit/e525078ee2da8dcd4803cbbb4c1109527d442f71))
* resolve auth token if no userId ([3d3334a](https://github.com/adobe/helix-snapshot-scheduler/commit/3d3334a126d5dc1dd386f4d1955679288d101497))

# [1.6.0](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.5.0...v1.6.0) (2026-06-23)


### Bug Fixes

* delete homepage schedule bug ([bc211b5](https://github.com/adobe/helix-snapshot-scheduler/commit/bc211b59b74038addb5522a5b6c7f1eba0caef27))
* since qp and profile email ([4dc69ae](https://github.com/adobe/helix-snapshot-scheduler/commit/4dc69ae7a82e4e68161389456e8473cc4e399f73))


### Features

* **deletePageSchedule:** dual-mode + triggeredBy in action audit ([cc8ac12](https://github.com/adobe/helix-snapshot-scheduler/commit/cc8ac1263701248ac0f4089240aca69fd151792c))
* **deleteSnapshotSchedule:** dual-mode + new action audit with triggeredBy ([c552214](https://github.com/adobe/helix-snapshot-scheduler/commit/c5522145043cd431bdac01dfa54a15c1796bb318))
* **getSchedule:** dual-mode with reusable view-schedule-intent nonce ([1d892fe](https://github.com/adobe/helix-snapshot-scheduler/commit/1d892fe478041f11202dae875176cb97e0d0acf3))
* **intent:** add postActionAuditLog helper supporting both auth modes ([ddc8113](https://github.com/adobe/helix-snapshot-scheduler/commit/ddc811354d8dfc3fbe744f43593ced03bab9130f))
* **intent:** add resolveDaUserId helper for DA mode action audits ([315635b](https://github.com/adobe/helix-snapshot-scheduler/commit/315635b9c7159df35e83de8c3b3f207e44890cab))
* **intent:** add verifyScheduleIntent happy path and not-found handling ([efc845c](https://github.com/adobe/helix-snapshot-scheduler/commit/efc845c856b610d7a292b68efd0221cd5c4d9d11))
* **intent:** enforce freshness window on schedule intent ([a242adb](https://github.com/adobe/helix-snapshot-scheduler/commit/a242adb47554c9b899cc9a4d3f9f005cf7adc01f))
* **intent:** enforce payload binding on schedule intent ([1a70e88](https://github.com/adobe/helix-snapshot-scheduler/commit/1a70e88894b5fb1e183d5022e031887ce270f3c7))
* **intent:** reserve single-use nonces in KV with 10-min TTL ([047f7e6](https://github.com/adobe/helix-snapshot-scheduler/commit/047f7e638f334e5a077382115eb9b7a3fc8207dc))
* **intent:** retry log readback once after 500ms on miss ([2825170](https://github.com/adobe/helix-snapshot-scheduler/commit/2825170b7eb632ed5278bb64832d453eafba513c))
* page scheduling for non-DA EDS sites ([dd5a8c0](https://github.com/adobe/helix-snapshot-scheduler/commit/dd5a8c01c854536c12b3ca3d846a6cae579dee7a))
* **schedulePage:** dual-mode auth via Sidekick intent or DA Authorization ([2a3e074](https://github.com/adobe/helix-snapshot-scheduler/commit/2a3e074f9d39b441a6739a5804a568393eda02b3))

# [1.5.0](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.4.4...v1.5.0) (2026-04-03)


### Bug Fixes

* align snapshot scheduling to the new api format as well ([04e5749](https://github.com/adobe/helix-snapshot-scheduler/commit/04e5749d44f5e953d74430e0dc61a429e3d5ee4b))
* allows cors for schedule GET call ([6e9e862](https://github.com/adobe/helix-snapshot-scheduler/commit/6e9e8629a95230aa14acaa35b43ff2f8172c21ce))
* error responses should include cors headers ([3990824](https://github.com/adobe/helix-snapshot-scheduler/commit/3990824e9d49deaf1c5fc1e29a985722b715162b))
* update apis to be consistent with org/site in the url ([2d56102](https://github.com/adobe/helix-snapshot-scheduler/commit/2d561020d7d6bf81c22ad4de711133d17851cd3d))
* use named greedy params instead of wildcard for delete routes ([7816ca4](https://github.com/adobe/helix-snapshot-scheduler/commit/7816ca466af73d84950a52e747d321d6e53f2097))


### Features

* add delete route for snapshot schedules and standardize api routes ([a9b1736](https://github.com/adobe/helix-snapshot-scheduler/commit/a9b1736bcd3eb5f4f3b699a17bd1e913b876441c))
* adding delete snapshot schedule to the api route ([068debd](https://github.com/adobe/helix-snapshot-scheduler/commit/068debd04bdff2d95974b5401715d5529d33e8af))

## [1.4.4](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.4.3...v1.4.4) (2026-03-17)


### Bug Fixes

* give proper response with cors headers when register is successful ([26ddf1a](https://github.com/adobe/helix-snapshot-scheduler/commit/26ddf1a6ebe4c4e884230820dfbdeeb4fa498986))
* give proper response with cors headers when register is successful ([18487f8](https://github.com/adobe/helix-snapshot-scheduler/commit/18487f8425cd22bafb3e71695b5a8fc0d353684b))

## [1.4.3](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.4.2...v1.4.3) (2026-03-17)


### Bug Fixes

* add preflight options for register endpoint ([5047c09](https://github.com/adobe/helix-snapshot-scheduler/commit/5047c09e284742f510e560d5f8782d51f839d26c))
* add preflight options for register endpoint ([ffd9f34](https://github.com/adobe/helix-snapshot-scheduler/commit/ffd9f34899e7efd0486c79220f463d52d28a1ba4))

## [1.4.2](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.4.1...v1.4.2) (2026-03-17)


### Bug Fixes

* keep both da.live origins ([a9c77c8](https://github.com/adobe/helix-snapshot-scheduler/commit/a9c77c8ef68aaaf731b9e6fa4c682d93a7dbbea4))
* keep both da.live origins ([522201c](https://github.com/adobe/helix-snapshot-scheduler/commit/522201c369a0ba12d92e3d5b7da6f516493654c0))

## [1.4.1](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.4.0...v1.4.1) (2026-03-17)


### Bug Fixes

* add delete route for pages, and additional check before publishing ([81e8e1e](https://github.com/adobe/helix-snapshot-scheduler/commit/81e8e1eba1a4ddc816dd5dfc376401410414f775))
* add delete route for pages, and additional check before publishing ([68e1334](https://github.com/adobe/helix-snapshot-scheduler/commit/68e1334043831a992003167f480f21f934277f02))
* da.live allowed origin ([511fc82](https://github.com/adobe/helix-snapshot-scheduler/commit/511fc82828872be0ff0559ec99e32a091bf1acc1))
* DELETE should not have body. just provide path ([ff87976](https://github.com/adobe/helix-snapshot-scheduler/commit/ff879765ef16595d0e02b671802d7e67eda8d7af))

# [1.4.0](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.3.0...v1.4.0) (2026-03-11)


### Features

* store userId if passed in while updating schedule ([b2bedc5](https://github.com/adobe/helix-snapshot-scheduler/commit/b2bedc5838758535bfb4d4c4fe1d9fbb1fba8ad5))
* store userId if passed in while updating schedule ([d88726d](https://github.com/adobe/helix-snapshot-scheduler/commit/d88726de1aff906aa5d6a86b688c33c306aed335))

# [1.3.0](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.2.0...v1.3.0) (2026-03-09)


### Bug Fixes

* allow calls to get schedule ([6163b16](https://github.com/adobe/helix-snapshot-scheduler/commit/6163b162d43796ccc02adf95b3189cbf07e9ed96))
* cleanup response formatting ([b0df1cc](https://github.com/adobe/helix-snapshot-scheduler/commit/b0df1cca50959881d04912dd3dd9e825a6c17d7a))


### Features

* get schedule for a single path ([667f5df](https://github.com/adobe/helix-snapshot-scheduler/commit/667f5dfe7235368b1625f36f367deb878a198818))

# [1.2.0](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.1.4...v1.2.0) (2026-03-09)


### Bug Fixes

* add publish permissions check ([b778088](https://github.com/adobe/helix-snapshot-scheduler/commit/b7780886cc06077bc2732a7a34246ac3c97757ac))
* audit log ([f0d6e52](https://github.com/adobe/helix-snapshot-scheduler/commit/f0d6e52d1098e3c42f4a0286f334fd15240d3bce))
* use user auth token to make log call ([6887a07](https://github.com/adobe/helix-snapshot-scheduler/commit/6887a0760d96f74105fe713ba20ecbf30764333d))


### Features

* handle single page scheduling ([087a241](https://github.com/adobe/helix-snapshot-scheduler/commit/087a241f2ea8f58f41de7903bc63b29256afca3b))

## [1.1.4](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.1.3...v1.1.4) (2025-12-18)


### Bug Fixes

* allow localhost testing for tools ([9ac4073](https://github.com/adobe/helix-snapshot-scheduler/commit/9ac4073e02274339137aae373d5512c8c4b10e46))

## [1.1.3](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.1.2...v1.1.3) (2025-11-25)


### Bug Fixes

* add post body for approve call ([f6d7c10](https://github.com/adobe/helix-snapshot-scheduler/commit/f6d7c10d173e6537eb556bb8a678641716846eed))

## [1.1.2](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.1.1...v1.1.2) (2025-11-25)


### Bug Fixes

* error handling issue ([4ba6f3b](https://github.com/adobe/helix-snapshot-scheduler/commit/4ba6f3bd127a02c12593690234b637dc40a3f180))

## [1.1.1](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.1.0...v1.1.1) (2025-11-25)


### Bug Fixes

* putting the content-type header back for now ([0d3d58d](https://github.com/adobe/helix-snapshot-scheduler/commit/0d3d58dbcae57d9dd11de84c0fc5fb1dadb9af2e))
* review approve endpoint ([f6d4ab3](https://github.com/adobe/helix-snapshot-scheduler/commit/f6d4ab36253df499d5d57441213bf40778eac4f0))

# [1.1.0](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.0.8...v1.1.0) (2025-11-25)


### Features

* add review approve option ([3497cc3](https://github.com/adobe/helix-snapshot-scheduler/commit/3497cc37504956dd48adf34b2456bc253802593d))

## [1.0.8](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.0.7...v1.0.8) (2025-11-25)


### Bug Fixes

* add additional Auth header while fetching snapshot manifest ([8299f19](https://github.com/adobe/helix-snapshot-scheduler/commit/8299f19eecb5ad1b771162f5ee405832593ebb14))

## [1.0.7](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.0.6...v1.0.7) (2025-11-25)


### Bug Fixes

* dlq cleanup ([4944c29](https://github.com/adobe/helix-snapshot-scheduler/commit/4944c29c434177a98278321ec886034e26736f72))
* lint issue ([c95458c](https://github.com/adobe/helix-snapshot-scheduler/commit/c95458c10210437729623f09bac4999b1682b65a))
* update package-lock file ([7ceaf1d](https://github.com/adobe/helix-snapshot-scheduler/commit/7ceaf1d7f1cb88629db9d4e8ea85bbc8c009ebe7))
* updating all package lock files ([d8cff34](https://github.com/adobe/helix-snapshot-scheduler/commit/d8cff34411368fe62b77ccdc559baaac71d88a23))
* upgrade to node 24 ([9eb4d38](https://github.com/adobe/helix-snapshot-scheduler/commit/9eb4d3888efd49193ff229287553b182aec40a3c))

## [1.0.6](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.0.5...v1.0.6) (2025-10-15)


### Bug Fixes

* debugging ([f3717d6](https://github.com/adobe/helix-snapshot-scheduler/commit/f3717d68601084268753ef5bb4353b19b57108bc))
* debugging ([c647abb](https://github.com/adobe/helix-snapshot-scheduler/commit/c647abb9cf1ad22a2c319ca0d5862f758db22412))
* debugging more ([f0aa195](https://github.com/adobe/helix-snapshot-scheduler/commit/f0aa195f1530341cd9ed7ee63851413623e8eac1))
* more debugs ([d1bd1f2](https://github.com/adobe/helix-snapshot-scheduler/commit/d1bd1f25b352b2bb20e8dd7961548c1780d4bb00))
* tweaks to get final publish call working ([789913e](https://github.com/adobe/helix-snapshot-scheduler/commit/789913e4819ee635206143daacbc9c00d01f544d))

## [1.0.5](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.0.4...v1.0.5) (2025-10-14)


### Bug Fixes

* allowing for da-nx testing ([684e71e](https://github.com/adobe/helix-snapshot-scheduler/commit/684e71ed702186a6b6d3ebe1e9294207fa7c000b))
* switch apiToken to apiKey to be consistent ([27cdb0b](https://github.com/adobe/helix-snapshot-scheduler/commit/27cdb0bd99eb83d4c69e5e2b87ec725c19a6d9a0))
* updating publish to use apiKey instead of apiToken ([c18aee5](https://github.com/adobe/helix-snapshot-scheduler/commit/c18aee510f1c13d8f3f65f0162cb502f4881f82b))

## [1.0.4](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.0.3...v1.0.4) (2025-10-08)


### Bug Fixes

* allow additional headers in cors ([fe3a099](https://github.com/adobe/helix-snapshot-scheduler/commit/fe3a0998aca0aad6c727b8656fbe134a46377821))
* cors issue for register requests from browser ([47da3f0](https://github.com/adobe/helix-snapshot-scheduler/commit/47da3f0cfa451f0eba90e5adf7a3ef24f42b7d04))

## [1.0.3](https://github.com/adobe/helix-snapshot-scheduler/compare/v1.0.2...v1.0.3) (2025-10-04)


### Bug Fixes

* add package-lock.json to fix semantic release issue ([5811dac](https://github.com/adobe/helix-snapshot-scheduler/commit/5811dacaedc292d92a296eb8d926d8d3dd2fdc1a))
* single semantic release deploying all workers ([dc76c42](https://github.com/adobe/helix-snapshot-scheduler/commit/dc76c423a365bf161f94841566873d67933626e7))
* switched to one semantic release to deploy all workers ([bb3fb63](https://github.com/adobe/helix-snapshot-scheduler/commit/bb3fb63f5a3df5cb9e6f847bb02d13720dd146cc))
* testing semantic release ([493d2ac](https://github.com/adobe/helix-snapshot-scheduler/commit/493d2acfcc322f0e1a5f11899875283b0a247043))

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
