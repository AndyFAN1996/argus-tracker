## 0.0.10

- stop recording instead of restarting forever when the ingest endpoint keeps rejecting the session token with 401:
  restarts back off exponentially and are capped per tracker instance, a locked instance fails `start()` with the exported `UNAUTHORISED_RESTART_LIMIT` reason, and rejected batches are dropped from the upload store

## 0.0.9

- skip beacon network requests

## 0.0.8

- capture only failed network responses: non-200 status codes or business responses with a `code` other than `0`

## 0.0.7

- fix resnapshot masking unrelated nodes: node ids restart from zero, so stale sanitizer entries could obscure or hide newly registered nodes

## 0.0.6

- add a public `resnapshot()` API for refreshing the recorded DOM snapshot
- preserve iframe load listeners across resnapshots and remove them when no longer needed

## 0.0.5

- fix detached DOM memory leaks caused by throttled node-data arguments being retained for the lifetime of the tracker

## 0.0.4

- flush pending renderer messages before forcing the worker batch to upload

## 0.0.3

- allow trusted desktop hosts to report the embedded browser and actual host OS when starting a session

## 0.0.2

- preserve the full upload-root-relative generated bundle path when uploading SourceMaps

## 0.0.1

- initial public release of Argus Tracker
- add the SourceMap upload CLI
