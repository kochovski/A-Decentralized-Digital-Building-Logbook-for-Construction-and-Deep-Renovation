require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require('./swagger.json');

const {
    createDID,
    resolveDID,
    revokeDID,
    issueBuildingCredential,
    fetchAllBuildingCredentials,
    updateBuildingCredential,
    deleteBuildingCredential
} = require('./didController');

// -----------------------------------------------------------------------------
// Additional dependencies and state for performance testing
//
// These helpers and arrays are used to implement the `/perf` endpoints which
// execute the underlying CRUD operations 100 times to gather timing metrics.
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

// Storage for subject DIDs and VC IDs generated during performance runs.
const performanceSubjectDIDs = [];
const performanceVCIDs = [];

// Helper to persist an array of timing measurements (in milliseconds) to a CSV
// file. Each timing value is formatted to four decimal places. The file is
// written relative to this module's directory.
function writeTimingsToCsv(filename, timings) {
    const header = 'index,time_ms';
    const lines = timings.map((ms, idx) => {
        const value = (typeof ms === 'number' ? ms : parseFloat(ms)).toFixed(4);
        return `${idx + 1},${value}`;
    });
    const csvContent = [header, ...lines].join('\n');
    fs.writeFileSync(path.join(__dirname, filename), csvContent, 'utf8');
}

const PORT = process.env.PORT || 3000;
const ALCHEMY_API_URL = process.env.ALCHEMY_API_URL;
const FIXED_PRIVATE_KEY = process.env.FIXED_PRIVATE_KEY;
const HOLESKY_CHAIN_ID = 17000; // Holesky testnet chainId (example)

// Initialize Express app
const app = express();
app.use(bodyParser.json());

// =========================
// Swagger Setup
// =========================
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// =========================
// Routes
// =========================

// 1a. Create DID from fixed private key
app.post('/did/owner', async (req, res) => {
    try {
        const result = await createDID(ALCHEMY_API_URL, HOLESKY_CHAIN_ID, FIXED_PRIVATE_KEY);
        res.status(200).json({
            message: 'DID created successfully',
            did: result.did
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({error: err.message});
    }
});

// 1b. Create DID from random wallet key
app.post('/did/subject', async (req, res) => {
    try {
        const result = await createDID(ALCHEMY_API_URL, HOLESKY_CHAIN_ID, null);
        res.status(200).json({
            message: 'DID created successfully',
            did: result.did
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({error: err.message});
    }
});

// 2. Resolve DID
app.get('/did/resolve', async (req, res) => {
    try {
        const {address} = req.query;
        if (!address) {
            res.status(400).json({error: 'Missing address query param'});
        } else {
            const result = await resolveDID(address);
            res.status(200).json({
                message: 'DID resolved successfully',
                didDocument: result.didDocument
            });
        }
    } catch (err) {
        console.error(err);
        res.status(500).json({error: err.message});
    }
});

// 3. Revoke DID
app.delete('/did/revoke', async (req, res) => {
    try {
        const {address, pkey} = req.query;
        if (!address || !pkey) {
            res.status(400).json({error: 'Missing address or pkey query param'});
        } else {
            const result = await revokeDID(address, pkey);
            res.status(200).json({
                message: 'DID revoked successfully',
                transactionHash: result
            });
        }
    } catch (err) {
        console.error(err);
        res.status(500).json({error: err.message});
    }
});

// 6. Issue a verifiable credential
app.post('/vc', async (req, res) => {
    try {
        const buildingData = req.body;
        const result = await issueBuildingCredential(buildingData, FIXED_PRIVATE_KEY);

        res.status(200).json({
            message: 'Building credential issued',
            result
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({error: error.message});
    }
});

// Fetch all VCs
app.get('/vc', (req, res) => {
    try {
        const credentials = fetchAllBuildingCredentials();
        res.status(200).json({
            message: 'Building credentials fetched successfully',
            credentials
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({error: error.message});
    }
});

// Update a specific VC by ID
app.put('/vc/:id', (req, res) => {
    try {
        const vcId = req.params.id;
        const newData = req.body;
        const updatedVC = updateBuildingCredential(vcId, newData);

        res.status(200).json({
            message: 'Building credential updated',
            credential: updatedVC
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({error: error.message});
    }
});

// Delete a specific VC by ID
app.delete('/vc/:id', (req, res) => {
    try {
        const vcId = req.params.id;
        deleteBuildingCredential(vcId);

        res.status(200).json({
            message: 'Building credential deleted'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({error: error.message});
    }
});

// ============================================================================
// Performance/Baseline Endpoints
//
// Each of these endpoints runs the corresponding CRUD operation 100 times and
// records the duration of each call with four‑decimal‑place accuracy. The
// results are written to CSV files in the project root. The `/perf/did/subject`
// endpoint must be called first to seed the subject DID list, and `/perf/vc`
// must be called before update/delete operations on credentials.

// Create 100 subject DIDs
app.post('/perf/did/subject', async (req, res) => {
    try {
        performanceSubjectDIDs.length = 0;
        const timings = [];
        for (let i = 0; i < 100; i++) {
            const start = process.hrtime.bigint();
            const didResult = await createDID(ALCHEMY_API_URL, HOLESKY_CHAIN_ID, null);
            const end = process.hrtime.bigint();
            const durationMs = Number(end - start) / 1e6;
            timings.push(durationMs);
            performanceSubjectDIDs.push({ did: didResult.did, privateKey: didResult.privateKey });
        }
        writeTimingsToCsv('subject_did_create_times.csv', timings);
        res.status(200).json({
            message: 'Created 100 subject DIDs and recorded timing results',
            csvFile: 'subject_did_create_times.csv'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

// Resolve 100 subject DIDs
app.get('/perf/did/resolve', async (req, res) => {
    try {
        if (performanceSubjectDIDs.length === 0) {
            return res.status(400).json({ error: 'No subject DIDs to resolve. Run POST /perf/did/subject first.' });
        }
        const timings = [];
        for (const { did } of performanceSubjectDIDs) {
            const start = process.hrtime.bigint();
            await resolveDID(did);
            const end = process.hrtime.bigint();
            const durationMs = Number(end - start) / 1e6;
            timings.push(durationMs);
        }
        writeTimingsToCsv('subject_did_resolve_times.csv', timings);
        res.status(200).json({
            message: 'Resolved 100 subject DIDs and recorded timing results',
            csvFile: 'subject_did_resolve_times.csv'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

// Issue 100 verifiable credentials with random metadata
app.post('/perf/vc', async (req, res) => {
    try {
        performanceVCIDs.length = 0;
        const timings = [];
        // Initialise owner and subject DIDs for this run
        await createDID(ALCHEMY_API_URL, HOLESKY_CHAIN_ID, FIXED_PRIVATE_KEY);
        await createDID(ALCHEMY_API_URL, HOLESKY_CHAIN_ID, null);
        // Helper to generate random building data
        function randomBuildingData() {
            const materialsList = ['concrete', 'steel', 'glass', 'wood', 'brick', 'aluminium'];
            const energyRatings = ['A+', 'A', 'B', 'C', 'D'];
            const numMaterials = 1 + Math.floor(Math.random() * 3);
            const selected = [];
            while (selected.length < numMaterials) {
                const material = materialsList[Math.floor(Math.random() * materialsList.length)];
                if (!selected.includes(material)) selected.push(material);
            }
            const energyEfficiency = energyRatings[Math.floor(Math.random() * energyRatings.length)];
            const ifcReference = `IFC4_3#${uuidv4()}`;
            return { buildingMaterials: selected, energyEfficiency, ifcReference };
        }
        for (let i = 0; i < 100; i++) {
            const buildingData = randomBuildingData();
            const start = process.hrtime.bigint();
            const result = await issueBuildingCredential(buildingData, FIXED_PRIVATE_KEY);
            const end = process.hrtime.bigint();
            const durationMs = Number(end - start) / 1e6;
            timings.push(durationMs);
            if (result && result.vcId) {
                performanceVCIDs.push(result.vcId);
            }
        }
        writeTimingsToCsv('vc_issue_times.csv', timings);
        res.status(200).json({
            message: 'Issued 100 verifiable credentials and recorded timing results',
            csvFile: 'vc_issue_times.csv'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

// Fetch verifiable credentials 100 times
app.get('/perf/vc', (req, res) => {
    try {
        const timings = [];
        for (let i = 0; i < 100; i++) {
            const start = process.hrtime.bigint();
            fetchAllBuildingCredentials();
            const end = process.hrtime.bigint();
            const durationMs = Number(end - start) / 1e6;
            timings.push(durationMs);
        }
        writeTimingsToCsv('vc_fetch_times.csv', timings);
        res.status(200).json({
            message: 'Fetched verifiable credentials 100 times and recorded timing results',
            csvFile: 'vc_fetch_times.csv'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

// Update a verifiable credential 100 times
app.put('/perf/vc/update', (req, res) => {
    try {
        if (performanceVCIDs.length === 0) {
            return res.status(400).json({ error: 'No verifiable credentials to update. Run POST /perf/vc first.' });
        }
        const vcId = performanceVCIDs[0];
        const timings = [];
        const energyRatings = ['A+', 'A', 'B', 'C', 'D'];
        for (let i = 0; i < 100; i++) {
            const newRating = energyRatings[Math.floor(Math.random() * energyRatings.length)];
            const newData = { energyEfficiency: newRating };
            const start = process.hrtime.bigint();
            updateBuildingCredential(vcId, newData);
            const end = process.hrtime.bigint();
            const durationMs = Number(end - start) / 1e6;
            timings.push(durationMs);
        }
        writeTimingsToCsv('vc_update_times.csv', timings);
        res.status(200).json({
            message: 'Updated a verifiable credential 100 times and recorded timing results',
            csvFile: 'vc_update_times.csv'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

// Delete all verifiable credentials
app.delete('/perf/vc', (req, res) => {
    try {
        if (performanceVCIDs.length === 0) {
            return res.status(400).json({ error: 'No verifiable credentials to delete. Run POST /perf/vc first.' });
        }
        const timings = [];
        const ids = [...performanceVCIDs];
        for (const id of ids) {
            const start = process.hrtime.bigint();
            deleteBuildingCredential(id);
            const end = process.hrtime.bigint();
            const durationMs = Number(end - start) / 1e6;
            timings.push(durationMs);
        }
        performanceVCIDs.length = 0;
        writeTimingsToCsv('vc_delete_times.csv', timings);
        res.status(200).json({
            message: 'Deleted all verifiable credentials and recorded timing results',
            csvFile: 'vc_delete_times.csv'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

// Revoke 100 subject DIDs
app.delete('/perf/did/revoke', async (req, res) => {
    try {
        if (performanceSubjectDIDs.length === 0) {
            return res.status(400).json({ error: 'No subject DIDs to revoke. Run POST /perf/did/subject first.' });
        }
        const timings = [];
        for (const { did, privateKey } of performanceSubjectDIDs) {
            const start = process.hrtime.bigint();
            await revokeDID(did, privateKey);
            const end = process.hrtime.bigint();
            const durationMs = Number(end - start) / 1e6;
            timings.push(durationMs);
        }
        performanceSubjectDIDs.length = 0;
        writeTimingsToCsv('subject_did_revoke_times.csv', timings);
        res.status(200).json({
            message: 'Revoked all subject DIDs and recorded timing results',
            csvFile: 'subject_did_revoke_times.csv'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

// Start the server
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Swagger running on:  http://localhost:${PORT}/api-docs/`);
});