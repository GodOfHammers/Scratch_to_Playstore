const fs = require('fs-extra');
const path = require('path');
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const { exec } = require('child_process');

const argv = yargs(hideBin(process.argv))
    .option('input', {
        alias: 'i',
        description: 'Path to input .sb3 file (used to locate build folder)',
        type: 'string',
        demandOption: true
    })
    .option('password', {
        alias: 'p',
        description: 'Password for keystore and key',
        type: 'string',
        demandOption: true
    })
    .option('alias', {
        alias: 'a',
        description: 'Key Alias',
        type: 'string',
        default: 'my-key-alias'
    })
    .help()
    .argv;

const inputFile = path.resolve(argv.input);
const password = argv.password;
const keyAlias = argv.alias;

const outputDir = path.dirname(inputFile);
const baseName = path.basename(inputFile, path.extname(inputFile));
const buildDir = path.join(outputDir, 'build_' + baseName);
const cordovaDir = path.join(buildDir, 'cordova_project');
const keystoreName = 'release.keystore';
const keystorePath = path.join(outputDir, keystoreName);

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

async function main() {
    console.log("=== Android Release Builder ===");

    if (!fs.existsSync(cordovaDir)) {
        console.error(`Error: Build directory not found at ${cordovaDir}`);
        console.error("Please run convert.js first to generate the project.");
        process.exit(1);
    }

    // 1. Generate Keystore if missing
    if (!fs.existsSync(keystorePath)) {
        console.log(`\nGenerating new keystore at: ${keystorePath}`);
        console.log("Creating a 2048-bit RSA key valid for 10000 days...");

        // dname fields: CN=CommonName, OU=OrgUnit, O=Org, L=Locality, S=State, C=Country
        // For automation, we use generic values. User can change this in logic if needed.
        const dname = "CN=Developer, OU=Indie, O=GameDev, L=Unknown, ST=Unknown, C=US";

        try {
            await runCommand(
                `keytool -genkey -v -keystore "${keystoreName}" -alias "${keyAlias}" -keyalg RSA -keysize 2048 -validity 10000 -storepass "${password}" -keypass "${password}" -dname "${dname}"`,
                outputDir
            );
            console.log("\x1b[32mKeystore generated successfully.\x1b[0m");
            console.log("\x1b[33mIMPORTANT: Backup 'release.keystore'. If you lose this, you cannot update your app on the Play Store!\x1b[0m");
        } catch (e) {
            console.error("\x1b[31mFailed to generate keystore.\x1b[0m");
            console.error("Ensure 'keytool' (from Java JDK) is in your PATH.");
            process.exit(1);
        }
    } else {
        console.log(`\nUsing existing keystore: ${keystorePath}`);
    }

    // 2. Create/Update build.json
    console.log("\nConfiguring build.json...");
    // Paths in build.json can be relative to the cordova project root or absolute.
    // Absolute is safer.
    // Note: Windows paths need escaping in JSON

    const buildConfig = {
        android: {
            release: {
                keystore: keystorePath,
                storePassword: password,
                alias: keyAlias,
                password: password,
                keystoreType: ""
            }
        }
    };

    const buildJsonPath = path.join(cordovaDir, 'build.json');
    await fs.writeJson(buildJsonPath, buildConfig, { spaces: 4 });
    console.log(`build.json created at ${buildJsonPath}`);

    // 3. Build Release Bundle
    console.log("\nBuilding Release AAB...");
    // Cordova uses the presence of build.json to automatically sign
    const buildCmd = 'npx cordova build android --release -- --packageType=bundle';

    try {
        await runCommand(buildCmd, cordovaDir);

        const outputPath = path.join(cordovaDir, 'platforms', 'android', 'app', 'build', 'outputs', 'bundle', 'release');

        console.log("\n\x1b[32mBUILD SUCCESSFUL!\x1b[0m");
        console.log("Your signed release bundle is located at:");
        console.log(outputPath);
        console.log("\nYou can upload the .aab file in that folder directly to the Google Play Console.");

    } catch (e) {
        console.error("\x1b[31mBuild failed.\x1b[0m");
        console.error("Check the output above for errors.");
        // Often failures are due to SDK or signing config
    }
}

main();
