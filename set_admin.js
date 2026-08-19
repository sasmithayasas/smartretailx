const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const fs = require('fs');

const serviceAccountPath = './serviceAccountKey.json';

if (!fs.existsSync(serviceAccountPath)) {
  console.error("ERROR: serviceAccountKey.json not found!");
  console.error("Please download it from Firebase Console (Project Settings -> Service Accounts -> Generate new private key)");
  console.error("and save it in this directory as serviceAccountKey.json");
  process.exit(1);
}

const serviceAccount = require(serviceAccountPath);

initializeApp({
  credential: cert(serviceAccount)
});

async function setAdminClaim(email) {
  try {
    let user;
    try {
      user = await getAuth().getUserByEmail(email);
    } catch (error) {
      if (error.code === 'auth/user-not-found') {
        console.log(`User ${email} not found. Creating new user...`);
        user = await getAuth().createUser({
          email: email,
          password: 'AdminPassword123!',
          emailVerified: true
        });
        console.log(`Created new user with password: AdminPassword123!`);
      } else {
        throw error;
      }
    }
    
    await getAuth().setCustomUserClaims(user.uid, { admin: true });
    console.log(`Success! Granted 'admin' custom claim to user: ${email} (UID: ${user.uid})`);
    
    // Note: The user needs to sign out and sign back in to receive the new claim in their token.
  } catch (error) {
    console.error("Error setting custom claim:", error.message);
  } finally {
    process.exit(0);
  }
}

const targetEmail = process.argv[2] || 'admin@yasasretail.cfd';
console.log(`Setting admin claim for: ${targetEmail}...`);
setAdminClaim(targetEmail);
