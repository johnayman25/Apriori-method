document.addEventListener('DOMContentLoaded', () => {
    // UI Elements
    const datasetInput = document.getElementById('datasetInput');
    const minSupportInput = document.getElementById('minSupport');
    const minConfidenceInput = document.getElementById('minConfidence');
    const runAlgorithmBtn = document.getElementById('runAlgorithmBtn');
    const downloadPdfBtn = document.getElementById('downloadPdfBtn');

    const resultsSection = document.getElementById('resultsSection');
    const iterationsContainer = document.getElementById('iterationsContainer');
    const rulesTableBody = document.querySelector('#rulesTable tbody');

    let chartInstance = null;
    let transactions = [];

    // Event Listeners
    runAlgorithmBtn.addEventListener('click', runApriori);

    downloadPdfBtn.addEventListener('click', () => {
        const element = document.querySelector('.app-container');
        const opt = {
            margin: 10,
            filename: 'apriori-results.pdf',
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { scale: 2 },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };
        html2pdf().set(opt).from(element).save();
    });

    // Functions
    function parseTextarea() {
        transactions = [];
        const text = datasetInput.value;
        const lines = text.split('\n');
        for (let line of lines) {
            line = line.trim();
            if (line) {
                // Split by comma, trim each item, remove empties
                const items = line.split(',').map(i => i.trim()).filter(i => i);
                if (items.length > 0) {
                    transactions.push(items);
                }
            }
        }
    }

    function runApriori() {
        parseTextarea();

        if (transactions.length === 0) {
            alert('Please enter at least one transaction in the dataset input.');
            return;
        }

        resultsSection.style.display = 'block';
        downloadPdfBtn.style.display = 'inline-flex';
        iterationsContainer.innerHTML = '';
        rulesTableBody.innerHTML = '';

        if (chartInstance) {
            chartInstance.destroy();
        }

        const minSupRatio = parseFloat(minSupportInput.value) / 100;
        const minConf = parseFloat(minConfidenceInput.value) / 100;
        const N = transactions.length;
        const minSupCount = Math.ceil(minSupRatio * N);

        let k = 1;
        let L_prev = [];
        let all_L = {}; // Stores all frequent itemsets mapping: sorted itemset string -> count

        // C1
        let C1 = {};
        transactions.forEach(t => {
            t.forEach(item => {
                if (!C1[item]) C1[item] = 0;
                C1[item]++;
            });
        });

        let C_current = Object.keys(C1).map(item => ({ itemset: [item], count: C1[item] }));

        while (C_current.length > 0) {
            // Render Ck
            const Ck_html = generateCandidateTableHtml(k, C_current, minSupCount, N);

            // Filter to get Lk
            const L_current = C_current.filter(c => c.count >= minSupCount);

            // Render Lk
            const Lk_html = generateFrequentTableHtml(k, L_current, minSupCount, N);

            // Append Iteration HTML
            const stepDiv = document.createElement('div');
            stepDiv.className = 'iteration-step';
            stepDiv.innerHTML = Ck_html + Lk_html;
            iterationsContainer.appendChild(stepDiv);

            // Store Lk
            L_current.forEach(l => {
                all_L[l.itemset.sort().join(',')] = l.count;
            });

            if (L_current.length === 0) break;

            L_prev = L_current.map(l => l.itemset.sort());
            k++;

            // Generate Ck+1
            C_current = generateCandidates(L_prev, k);

            // Calculate Support for Ck+1
            C_current.forEach(c => {
                c.count = calculateSupportCount(c.itemset, transactions);
            });
        }

        generateRules(all_L, minConf, N);
    }

    function generateCandidates(L_prev, k) {
        const candidates = [];
        const seen = new Set();

        for (let i = 0; i < L_prev.length; i++) {
            for (let j = i + 1; j < L_prev.length; j++) {
                const itemset1 = L_prev[i];
                const itemset2 = L_prev[j];

                let canJoin = true;
                if (k > 2) {
                    for (let m = 0; m < k - 2; m++) {
                        if (itemset1[m] !== itemset2[m]) {
                            canJoin = false;
                            break;
                        }
                    }
                }

                if (canJoin) {
                    const newItemset = Array.from(new Set([...itemset1, ...itemset2])).sort();
                    if (newItemset.length === k) {
                        const key = newItemset.join(',');
                        if (!seen.has(key)) {
                            // Prune step: check if all k-1 subsets are in L_prev
                            if (hasAllFrequentSubsets(newItemset, L_prev)) {
                                candidates.push({ itemset: newItemset, count: 0 });
                                seen.add(key);
                            }
                        }
                    }
                }
            }
        }
        return candidates;
    }

    function hasAllFrequentSubsets(candidate, L_prev) {
        const prevSetStrings = new Set(L_prev.map(l => l.join(',')));

        for (let i = 0; i < candidate.length; i++) {
            const subset = [...candidate];
            subset.splice(i, 1);
            if (!prevSetStrings.has(subset.join(','))) {
                return false;
            }
        }
        return true;
    }

    function calculateSupportCount(itemset, transactions) {
        let count = 0;
        for (const t of transactions) {
            let containsAll = true;
            const tSet = new Set(t);
            for (const item of itemset) {
                if (!tSet.has(item)) {
                    containsAll = false;
                    break;
                }
            }
            if (containsAll) count++;
        }
        return count;
    }

    function generateCandidateTableHtml(k, C, minSupCount, N) {
        let rows = C.map(c => {
            const isRejected = c.count < minSupCount;
            const rowClass = isRejected ? 'rejected-row' : '';
            return `
                <tr class="${rowClass}">
                    <td><span class="itemset-format">{${c.itemset.join(', ')}}</span></td>
                    <td>${c.count}</td>
                    <td><span class="calc-format">${c.count}/${N} = ${(c.count / N).toFixed(2)}</span></td>
                </tr>
            `;
        }).join('');

        if (C.length === 0) {
            rows = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted);">No candidates generated.</td></tr>`;
        }

        return `
            <div class="step-card candidate">
                <h4>Candidate Itemsets (C${k}) <span class="badge candidate">Step ${k}A</span></h4>
                <div class="table-responsive">
                    <table class="modern-table">
                        <thead>
                            <tr>
                                <th>Itemset</th>
                                <th>Count</th>
                                <th>Support Calculation</th>
                            </tr>
                        </thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function generateFrequentTableHtml(k, L, minSupCount, N) {
        let rows = L.map(l => {
            return `
                <tr>
                    <td><span class="itemset-format">{${l.itemset.join(', ')}}</span></td>
                    <td>${l.count}</td>
                    <td><span class="calc-format">&ge; min_sup (${minSupCount})</span></td>
                </tr>
            `;
        }).join('');

        if (L.length === 0) {
            rows = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted);">No frequent itemsets found. Algorithm stops.</td></tr>`;
        }

        return `
            <div class="step-card frequent">
                <h4>Frequent Itemsets (L${k}) <span class="badge frequent">Step ${k}B</span></h4>
                <div class="table-responsive">
                    <table class="modern-table">
                        <thead>
                            <tr>
                                <th>Itemset</th>
                                <th>Count</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function getSubsets(arr) {
        const subsets = [];
        const n = arr.length;
        for (let i = 1; i < (1 << n) - 1; i++) {
            const subset = [];
            for (let j = 0; j < n; j++) {
                if ((i & (1 << j)) > 0) {
                    subset.push(arr[j]);
                }
            }
            subsets.push(subset);
        }
        return subsets;
    }

    function generateRules(all_L, minConf, N) {
        const rules = [];
        const itemsets = Object.keys(all_L).map(k => k.split(','));

        itemsets.forEach(itemset => {
            if (itemset.length < 2) return; // Need at least 2 items for a rule

            const subsets = getSubsets(itemset);
            const supportAB = all_L[itemset.join(',')];

            subsets.forEach(A => {
                const B = itemset.filter(i => !A.includes(i));
                if (B.length === 0) return;

                const A_key = A.sort().join(',');
                const B_key = B.sort().join(',');

                const supportA = all_L[A_key];
                const supportB = all_L[B_key]; // Just for lift

                if (!supportA) return;

                const confidence = supportAB / supportA;

                if (confidence >= minConf) {
                    const lift = (confidence / (supportB / N)).toFixed(3);
                    const supportRule = (supportAB / N).toFixed(3);

                    rules.push({
                        A, B,
                        support: supportRule,
                        confidence: confidence.toFixed(3),
                        lift: parseFloat(lift),
                        calc: `${supportAB} / ${supportA}`
                    });
                }
            });
        });

        // Sort rules by confidence descending, then lift
        rules.sort((a, b) => b.confidence - a.confidence || b.lift - a.lift);

        // Display rules
        if (rules.length === 0) {
            rulesTableBody.innerHTML = `<tr><td colspan="5" style="text-align: center;">No strong rules found.</td></tr>`;
        } else {
            rules.forEach(r => {
                const isStrong = r.lift > 1 && r.confidence > 0.8;
                const tr = document.createElement('tr');
                if (isStrong) tr.className = 'strong-rule';

                tr.innerHTML = `
                    <td><span class="itemset-format">{${r.A.join(', ')}} &rarr; {${r.B.join(', ')}}</span></td>
                    <td>${r.support}</td>
                    <td>${r.confidence}</td>
                    <td>${r.lift}</td>
                    <td><span class="calc-format">${r.calc}</span></td>
                `;
                rulesTableBody.appendChild(tr);
            });

            drawRulesChart(rules);
        }
    }

    function drawRulesChart(rules) {
        const ctx = document.getElementById('rulesChart').getContext('2d');

        // Take top 15 rules for chart to avoid clutter
        const chartRules = rules.slice(0, 15);

        const labels = chartRules.map(r => `{${r.A.join(',')}}->{${r.B.join(',')}}`);
        const confidenceData = chartRules.map(r => r.confidence);
        const supportData = chartRules.map(r => r.support);

        chartInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'Confidence',
                        data: confidenceData,
                        backgroundColor: 'rgba(6, 182, 212, 0.7)',
                        borderColor: 'rgb(6, 182, 212)',
                        borderWidth: 1,
                        borderRadius: 4
                    },
                    {
                        label: 'Support',
                        data: supportData,
                        backgroundColor: 'rgba(168, 85, 247, 0.7)',
                        borderColor: 'rgb(168, 85, 247)',
                        borderWidth: 1,
                        borderRadius: 4
                    }
                ]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: {
                        position: 'top',
                        labels: {
                            color: '#f8fafc',
                            font: { family: "'Plus Jakarta Sans', sans-serif" }
                        }
                    },
                    tooltip: {
                        mode: 'index',
                        intersect: false,
                        backgroundColor: 'rgba(0, 0, 0, 0.8)',
                        titleColor: '#f8fafc',
                        bodyColor: '#f8fafc',
                        borderColor: 'rgba(255,255,255,0.1)',
                        borderWidth: 1
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        max: 1,
                        ticks: { color: '#94a3b8' },
                        grid: { color: 'rgba(255, 255, 255, 0.05)' }
                    },
                    x: {
                        ticks: { display: false }, // Hide x labels if too long
                        grid: { color: 'rgba(255, 255, 255, 0.05)' }
                    }
                }
            }
        });
    }
});
