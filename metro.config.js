const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Local Android builds keep large binary caches inside the ignored .expo directory.
config.resolver.blockList.push(/(^|[\\/])\.expo[\\/](android-sdk|jdk|avd|gradle)([\\/]|$)/);
module.exports = config;
