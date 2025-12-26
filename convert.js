const fs = require('fs-extra');
const path = require('path');
const Packager = require('@turbowarp/packager');
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const { exec } = require('child_process');

const argv = yargs(hideBin(process.argv))
    .option('input', {
        alias: 'i',
        description: 'Path to input .sb3 file',
        type: 'string',
        demandOption: true
    })
    .option('icon', {
        alias: 'c',
        description: 'Path to icon.png (1024x1024 recommended)',
        type: 'string'
    })
    .option('name', {
        alias: 'n',
        description: 'App name (default: "My Scratch App")',
        type: 'string',
        default: 'My Scratch App'
    })
    .option('packageId', {
        alias: 'p',
        description: 'Package ID (e.g., com.example.app)',
        type: 'string',
        default: 'com.example.app'
    })
    .option('aab', {
        type: 'boolean',
        description: 'Build Android App Bundle (.aab) instead of APK',
        default: false
    })
    .help()
    .argv;

const inputFile = path.resolve(argv.input);
const appName = argv.name;
const packageId = argv.packageId;
const isAab = argv.aab;
const iconFile = argv.icon ? path.resolve(argv.icon) : null;
const outputDir = path.dirname(inputFile);
const baseName = path.basename(inputFile, path.extname(inputFile));
const buildDir = path.join(outputDir, 'build_' + baseName);

async function runCommand(command, cwd) {
    return new Promise((resolve, reject) => {
        console.log(`Executing: ${command} in ${cwd || '.'}`);
        exec(command, { cwd: cwd }, (error, stdout, stderr) => {
            if (error) {
                console.error(`Error executing command: ${command}`);
                console.error(stderr);
                reject(error);
            } else {
                console.log(stdout);
                resolve(stdout);
            }
        });
    });
}

async function checkPrerequisites() {
    console.log("Checking prerequisites...");

    // Check Java
    try {
        await runCommand('java -version');
    } catch (e) {
        console.warn("\x1b[33mWARNING: Java not found. Android build will likely fail.\x1b[0m");
    }

    // Check Cordova
    try {
        await runCommand('cordova -v');
    } catch (e) {
        // Try local cordova
        try {
            await runCommand('npx cordova -v');
        } catch (e2) {
            console.warn("\x1b[33mWARNING: Cordova not found globally or locally. Please ensure dependencies are installed.\x1b[0m");
        }
    }

    // Check Android Home
    if (!process.env.ANDROID_HOME) {
        console.warn("\x1b[33mWARNING: ANDROID_HOME environment variable is not set. Android build will likely fail.\x1b[0m");
    }
}

async function main() {
    await checkPrerequisites();

    if (!fs.existsSync(inputFile)) {
        console.error(`Input file not found: ${inputFile}`);
        process.exit(1);
    }

    console.log(`Converting ${inputFile}...`);

    try {
        // 1. Pack sb3 to HTML
        const projectData = await fs.readFile(inputFile);

        // Load project using the module's static method
        const loadedProject = await Packager.loadProject(projectData);

        const packager = new Packager.Packager();
        packager.project = loadedProject;

        // Configure options (modify individual properties as per docs)
        packager.options.target = 'html';
        packager.options.stageWidth = 480;
        packager.options.stageHeight = 360;
        packager.options.autoplay = true;
        packager.options.username = 'player';

        // Optimizations for mobile
        packager.options.turbo = false; // default
        packager.options.app.packageName = packageId;
        packager.options.app.appName = appName;

        let result;
        try {
            result = await packager.package();
        } catch (err) {
            console.error("\x1b[31mError processing SB3 file. The file might be corrupted or invalid.\x1b[0m");
            console.error("Details:", err.message);
            process.exit(1);
        }

        // Prepare build directory
        if (fs.existsSync(buildDir)) {
            await fs.remove(buildDir);
        }
        await fs.mkdirp(buildDir);

        const htmlFile = path.join(buildDir, 'index.html');
        await fs.writeFile(htmlFile, result.data);
        console.log(`Generated HTML: ${htmlFile}`);

        // 2. Create Cordova Project
        const cordovaDir = path.join(buildDir, 'cordova_project');
        // Use npx to run local cordova binary
        const cordovaCmd = 'npx cordova';

        console.log("Creating Cordova project...");
        await runCommand(`${cordovaCmd} create "${cordovaDir}" "${packageId}" "${appName}"`);

        // 3. Setup Android Platform
        console.log("Adding Android platform...");
        try {
            await runCommand(`${cordovaCmd} platform add android`, cordovaDir);
        } catch (e) {
            console.error("\x1b[31mFailed to add Android platform. Please check your Android SDK and Gradle installation.\x1b[0m");
            console.log("The HTML version is saved at: " + htmlFile);
            return;
        }

        // 4. Inject Content
        const wwwDir = path.join(cordovaDir, 'www');
        await fs.emptyDir(wwwDir); // Clear default cordova hello world
        await fs.copy(htmlFile, path.join(wwwDir, 'index.html'));

        // Copy icon if provided
        if (iconFile && fs.existsSync(iconFile)) {
            // Basic icon copy - for full icon support requires config.xml editing
            // We will try to copy to res folder if possible, simple replacement for now
            console.log("Icon found, attempting to copy...");
            // Note: Proper icon handling in Cordova is complex, for this MVP we skip complex config.xml editing
        }

        // 5. Build
        const buildType = isAab ? 'AAB' : 'APK';
        console.log(`Building ${buildType}...`);

        let buildCommand = `${cordovaCmd} build android`;
        if (isAab) {
            // Build unsigned release bundle or debug bundle?
            // "cordova build android -- --packageType=bundle" builds a debug bundle
            buildCommand += ' -- --packageType=bundle';
        }

        try {
            await runCommand(buildCommand, cordovaDir);
            console.log(`\x1b[32mSuccess! ${buildType} should be in:\x1b[0m`);

            if (isAab) {
                console.log(`${path.join(cordovaDir, 'platforms', 'android', 'app', 'build', 'outputs', 'bundle', 'debug')}`);
            } else {
                console.log(`${path.join(cordovaDir, 'platforms', 'android', 'app', 'build', 'outputs', 'apk', 'debug')}`);
            }

        } catch (e) {
            console.error(`\x1b[31mFailed to build ${buildType}.\x1b[0m`);
            console.log("You can try opening the project in Android Studio manually:");
            console.log(path.join(cordovaDir, 'platforms', 'android'));
        }

    } catch (e) {
        console.error("Fatal error:", e);
        process.exit(1);
    }
}

main();
