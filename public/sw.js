// minimal service worker : its presence (with the manifest) makes the site installable as an app
// it caches nothing, so the app needs a network connection ; offline support (and the update handling that comes with it) is a later task
self.addEventListener("fetch", function(event) {});
