#!/usr/bin/env python3
"""Inject release signingConfigs into Expo-generated android/app/build.gradle."""
from pathlib import Path

p = Path("android/app/build.gradle")
text = p.read_text()

if "def keystorePropertiesFile" not in text:
    inject = """
def keystorePropertiesFile = rootProject.file("keystore.properties")
def keystoreProperties = new Properties()
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
}

"""
    text = text.replace("android {", inject + "android {", 1)

release_block = """
        release {
            if (keystorePropertiesFile.exists()) {
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
                storeFile file(keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
            }
        }
"""

if "signingConfigs {" in text and "storePassword keystoreProperties['storePassword']" not in text:
    # Insert release config before closing of signingConfigs
    marker = "            keyPassword 'android'\n        }\n    }"
    if marker in text:
        text = text.replace(
            marker,
            "            keyPassword 'android'\n        }" + release_block + "    }",
            1,
        )

# Point release buildType to release keystore when present
old_release_sign = "            signingConfig signingConfigs.debug"
new_release_sign = (
    "            signingConfig keystorePropertiesFile.exists() "
    "? signingConfigs.release : signingConfigs.debug"
)
# Only replace inside release buildType — first occurrence after "release {" is debug line historically
if "signingConfigs.release" not in text.split("buildTypes")[-1] or \
   "keystorePropertiesFile.exists()" not in text:
    # Replace the signingConfig line in release block specifically
    import re

    text2, n = re.subn(
        r"(buildTypes \{.*?release \{.*?)signingConfig signingConfigs\.debug",
        r"\1" + "signingConfig keystorePropertiesFile.exists() ? signingConfigs.release : signingConfigs.debug",
        text,
        count=1,
        flags=re.S,
    )
    if n:
        text = text2
    elif old_release_sign in text and new_release_sign not in text:
        # fallback: last debug signing in file context of release — replace second occurrence
        parts = text.split(old_release_sign)
        if len(parts) >= 2:
            # keep first (debug buildType), replace in release
            text = parts[0] + old_release_sign + new_release_sign.join(parts[1:]) if False else (
                parts[0] + old_release_sign + parts[1].replace(
                    # noop
                    "",
                    "",
                    1,
                )
            )
            # simpler approach:
            idx = text.find("        release {")
            if idx >= 0:
                sub = text[idx:]
                sub = sub.replace(old_release_sign, new_release_sign, 1)
                text = text[:idx] + sub

# Drop duplicate signingConfig lines in release
lines = text.splitlines()
out = []
in_release = False
seen_sign = False
brace = 0
for i, line in enumerate(lines):
    stripped = line.strip()
    if stripped.startswith("release {"):
        in_release = True
        seen_sign = False
        brace = 1
        out.append(line)
        continue
    if in_release:
        brace += stripped.count("{") - stripped.count("}")
        if "signingConfig" in stripped:
            if seen_sign:
                continue
            seen_sign = True
        out.append(line)
        if brace <= 0:
            in_release = False
        continue
    out.append(line)

p.write_text("\n".join(out) + "\n")
print("android/app/build.gradle patch OK")
