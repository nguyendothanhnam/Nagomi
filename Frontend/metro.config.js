const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// WebRTC imports a legacy subpath; the package root exports the same API.
// Keep resolution relative to the importer so WebRTC uses its own shim version.
config.resolver.resolveRequest = (context, moduleName, platform) =>
    context.resolveRequest(context, moduleName === 'event-target-shim/index' ? 'event-target-shim' : moduleName, platform);

module.exports = config;
