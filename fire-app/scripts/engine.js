/**
 * FireEngine - Pure JavaScript FIRE (Financial Independence, Retire Early) Calculation Engine
 * No DOM manipulation, no external dependencies, no API calls.
 * All functions are pure: input → output
 */

// Default configuration constants
const DEFAULTS = {
  annualReturn: 0.07,        // 7% real return
  inflation: 0.03,           // 3% inflation
  safeWithdrawalRate: 0.04,  // 4% safe withdrawal rate
  retirementTaxRate: 0.15,   // 15% tax rate in retirement
  retirementDuration: 30,    // years to plan for
  monteCarloRuns: 1000,      // number of simulation runs
  historicalMean: 0.105,     // 10.5% nominal historical mean return
  historicalStdDev: 0.175,   // 17.5% historical standard deviation
  spendingInRetirement: 0.80 // spend 80% of current in retirement
};

// ============================================================================
// CORE CALCULATIONS
// ============================================================================

/**
 * Calculate the FIRE Number: the portfolio size needed to retire.
 * Formula: FIRE Number = Annual Retirement Spending / Safe Withdrawal Rate
 *
 * @param {number} annualSpending - Annual spending in dollars
 * @param {number} swr - Safe withdrawal rate (e.g., 0.04 for 4%)
 * @returns {number} Portfolio size needed for FIRE
 */
function calculateFireNumber(annualSpending, swr) {
  if (swr <= 0) {
    throw new Error('Safe withdrawal rate must be greater than 0');
  }
  return annualSpending / swr;
}

/**
 * Calculate years to FIRE using iterative compound growth.
 * Solves: netWorth × (1 + return)^n + annualSavings × [((1 + return)^n - 1) / return] >= fireNumber
 *
 * @param {number} currentNetWorth - Current portfolio balance
 * @param {number} annualSavings - Annual savings contribution
 * @param {number} fireNumber - Target FIRE portfolio
 * @param {number} annualReturn - Expected annual return (real or nominal)
 * @returns {number} Years to reach FIRE number (fractional, e.g., 14.3)
 */
function calculateYearsToFire(currentNetWorth, annualSavings, fireNumber, annualReturn) {
  // Edge case: already at FIRE number
  if (currentNetWorth >= fireNumber) {
    return 0;
  }

  // Edge case: return so negative portfolio is destroyed each year
  if (annualReturn <= -1) {
    return Infinity;
  }

  let netWorth = currentNetWorth;
  let year = 0;
  const maxIterations = 1000; // prevent infinite loops

  // Special case: if return is very close to zero, use linear approximation
  if (Math.abs(annualReturn) < 0.0001) {
    if (annualSavings <= 0) return Infinity;
    return Math.max(0, (fireNumber - currentNetWorth) / annualSavings);
  }

  while (netWorth < fireNumber && year < maxIterations) {
    netWorth = netWorth * (1 + annualReturn) + annualSavings;
    year += 1;
  }

  // Calculate fractional year by interpolating the final partial year
  if (year >= maxIterations) {
    return Infinity;
  }

  const previousNetWorth = (netWorth - annualSavings) / (1 + annualReturn);
  const fractionalYear =
    year - 1 + (fireNumber - previousNetWorth) / (previousNetWorth * (1 + annualReturn) + annualSavings - previousNetWorth);

  return Math.max(0, fractionalYear);
}

/**
 * Project net worth year-by-year.
 * Formula: annual net worth = previous net worth × (1 + return) + annual savings
 *
 * @param {number} startAge - Starting age
 * @param {number} currentNetWorth - Current portfolio balance
 * @param {number} annualSavings - Annual savings (year 1)
 * @param {number} annualReturn - Annual return rate (real or nominal)
 * @param {number} years - Number of years to project
 * @param {number} annualRaise - Annual salary raise rate
 * @param {number} inflation - Annual inflation rate (used if useRealDollars is true)
 * @param {boolean} useRealDollars - If true, returns inflation-adjusted values
 * @returns {Array<{year: number, age: number, netWorth: number, passiveIncome: number, expenses: number, savings: number}>}
 */
function projectNetWorth(
  startAge,
  currentNetWorth,
  annualSavings,
  annualReturn,
  years,
  annualRaise = 0,
  inflation = DEFAULTS.inflation,
  useRealDollars = true
) {
  const projection = [];
  let netWorth = currentNetWorth;
  let savings = annualSavings;
  const swr = DEFAULTS.safeWithdrawalRate;

  // Adjust return if converting to real dollars
  const effectiveReturn = useRealDollars ? (1 + annualReturn) / (1 + inflation) - 1 : annualReturn;

  for (let i = 0; i < years; i++) {
    const year = i + 1;
    const age = startAge + i;
    const passiveIncome = netWorth * swr;
    const expenses = passiveIncome; // Assume we're withdrawing what we need
    netWorth = netWorth * (1 + effectiveReturn) + savings;
    savings *= 1 + annualRaise; // Increase savings with raises

    projection.push({
      year,
      age: Math.floor(age),
      netWorth: Math.round(netWorth),
      passiveIncome: Math.round(passiveIncome),
      expenses: Math.round(expenses),
      savings: Math.round(savings)
    });
  }

  return projection;
}

/**
 * Find the crossover point: first year where passive income >= annual expenses.
 *
 * @param {Array} projection - Array from projectNetWorth
 * @param {number} swr - Safe withdrawal rate
 * @returns {number|null} Year number where crossover occurs, or null if never
 */
function findCrossoverPoint(projection, swr = DEFAULTS.safeWithdrawalRate) {
  for (const entry of projection) {
    const passiveIncome = entry.netWorth * swr;
    if (passiveIncome >= entry.expenses) {
      return entry.year;
    }
  }
  return null;
}

// ============================================================================
// WITHDRAWAL STRATEGIES
// ============================================================================

/**
 * Apply guardrails strategy to withdrawal amount.
 * Reduce spending 10% if portfolio drops below 80% of initial value.
 * Increase spending 10% if portfolio exceeds 120% of initial value.
 *
 * @param {number} currentPortfolio - Current portfolio value
 * @param {number} baseWithdrawal - Base withdrawal amount
 * @param {number} initialPortfolio - Starting portfolio value
 * @returns {number} Adjusted withdrawal amount
 */
function applyGuardrails(currentPortfolio, baseWithdrawal, initialPortfolio) {
  const lowerBound = initialPortfolio * 0.8;
  const upperBound = initialPortfolio * 1.2;

  if (currentPortfolio < lowerBound) {
    return baseWithdrawal * 0.9; // Reduce by 10%
  } else if (currentPortfolio > upperBound) {
    return baseWithdrawal * 1.1; // Increase by 10%
  }

  return baseWithdrawal;
}

/**
 * Apply floor-and-ceiling strategy to withdrawal amount.
 * Spending stays between minRate% and maxRate% of current portfolio.
 *
 * @param {number} currentPortfolio - Current portfolio value
 * @param {number} minRate - Minimum withdrawal rate (e.g., 0.03)
 * @param {number} maxRate - Maximum withdrawal rate (e.g., 0.05)
 * @returns {number} Adjusted withdrawal amount
 */
function applyFloorCeiling(currentPortfolio, minRate, maxRate) {
  const minWithdrawal = currentPortfolio * minRate;
  const maxWithdrawal = currentPortfolio * maxRate;
  const baseWithdrawal = currentPortfolio * DEFAULTS.safeWithdrawalRate;

  return Math.max(minWithdrawal, Math.min(maxWithdrawal, baseWithdrawal));
}

// ============================================================================
// MONTE CARLO SIMULATION
// ============================================================================

/**
 * Generate a random return from a log-normal distribution.
 * Approximates historical market returns.
 *
 * @param {number} mean - Mean of log-normal distribution
 * @param {number} stdDev - Standard deviation
 * @returns {number} Random return value
 */
function generateLogNormalReturn(mean, stdDev) {
  // Convert to log-normal parameters
  const variance = stdDev * stdDev;
  const mu = Math.log((mean * mean) / Math.sqrt(variance + mean * mean));
  const sigma = Math.sqrt(Math.log(1 + variance / (mean * mean)));

  // Box-Muller transform for normal distribution
  const u1 = Math.random();
  const u2 = Math.random();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);

  // Convert to log-normal
  return Math.exp(mu + sigma * z) - 1;
}

/**
 * Run Monte Carlo simulation of portfolio survival.
 * Simulates random return sequences to show range of outcomes.
 *
 * @param {number} initialPortfolio - Starting portfolio value
 * @param {number} annualWithdrawal - Annual withdrawal amount (or base for dynamic strategies)
 * @param {number} years - Number of retirement years to simulate
 * @param {number} runs - Number of simulation runs (default 1000)
 * @param {string} strategy - 'fixed' (default), 'guardrails', or 'floor-ceiling'
 * @returns {{successRate: number, percentiles: {p10: Array, p25: Array, p50: Array, p75: Array, p90: Array}}}
 */
function runMonteCarlo(
  initialPortfolio,
  annualWithdrawal,
  years = DEFAULTS.retirementDuration,
  runs = DEFAULTS.monteCarloRuns,
  strategy = 'fixed'
) {
  const simulations = [];
  let successCount = 0;

  for (let run = 0; run < runs; run++) {
    const portfolioPath = [];
    let portfolio = initialPortfolio;
    let withdrawal = annualWithdrawal;

    for (let year = 0; year < years; year++) {
      // Withdraw first
      portfolio = Math.max(0, portfolio - withdrawal);
      portfolioPath.push(portfolio);

      // Apply strategy adjustments
      if (strategy === 'guardrails') {
        withdrawal = applyGuardrails(portfolio, annualWithdrawal, initialPortfolio);
      } else if (strategy === 'floor-ceiling') {
        withdrawal = applyFloorCeiling(portfolio, 0.03, 0.05);
      }

      // Generate random return and grow portfolio
      const randomReturn = generateLogNormalReturn(DEFAULTS.historicalMean, DEFAULTS.historicalStdDev);
      portfolio = portfolio * (1 + randomReturn);

      // Ensure portfolio never goes below zero
      portfolio = Math.max(0, portfolio);
    }

    simulations.push(portfolioPath);
    if (portfolio > 0) {
      successCount += 1;
    }
  }

  // Calculate success rate
  const successRate = successCount / runs;

  // Calculate percentiles for each year
  const percentiles = {
    p10: [],
    p25: [],
    p50: [],
    p75: [],
    p90: []
  };

  for (let year = 0; year < years; year++) {
    const yearValues = simulations.map((sim) => sim[year]).sort((a, b) => a - b);

    percentiles.p10.push(yearValues[Math.floor(runs * 0.1)]);
    percentiles.p25.push(yearValues[Math.floor(runs * 0.25)]);
    percentiles.p50.push(yearValues[Math.floor(runs * 0.5)]);
    percentiles.p75.push(yearValues[Math.floor(runs * 0.75)]);
    percentiles.p90.push(yearValues[Math.floor(runs * 0.9)]);
  }

  return {
    successRate: Math.round(successRate * 1000) / 1000,
    percentiles
  };
}

// ============================================================================
// FIRE VARIANTS
// ============================================================================

/**
 * Calculate Coast FIRE number.
 * How much do you need NOW (at current age) so it grows to your FIRE number by target age,
 * with zero additional contributions?
 *
 * @param {number} targetAge - Age when funds will be fully grown
 * @param {number} currentAge - Current age
 * @param {number} fireNumber - Target FIRE portfolio at target age
 * @param {number} annualReturn - Expected annual return
 * @returns {number} Portfolio size needed today to reach FIRE number
 */
function calculateCoastFireNumber(targetAge, currentAge, fireNumber, annualReturn) {
  const yearsToGrowth = targetAge - currentAge;

  if (yearsToGrowth <= 0) {
    return fireNumber;
  }

  if (annualReturn <= -1) {
    return fireNumber;
  }

  return fireNumber / Math.pow(1 + annualReturn, yearsToGrowth);
}

/**
 * Calculate all FIRE variants based on input parameters.
 * Returns lean, regular, fat, barista, and coast FIRE numbers.
 *
 * @param {Object} inputs - Input object with current financial situation
 * @returns {{lean: number, regular: number, fat: number, barista: number, coast: number}}
 */
function calculateFireVariants(inputs) {
  const swr = inputs.safeWithdrawalRate || DEFAULTS.safeWithdrawalRate;
  const annualReturn = inputs.annualReturn || DEFAULTS.annualReturn;
  const retirementTaxRate = inputs.retirementTaxRate || DEFAULTS.retirementTaxRate;

  // Calculate current annual spending
  const essentialMonthly = inputs.monthlyEssentialExpenses || 0;
  const discretionaryMonthly = inputs.monthlyDiscretionaryExpenses || 0;
  const annualOneTime = inputs.annualOneTimeExpenses || 0;
  const currentAnnualSpending = (essentialMonthly + discretionaryMonthly) * 12 + annualOneTime;

  // Lean FIRE: minimal spending
  const leanSpending = inputs.leanAnnualSpending || currentAnnualSpending * 0.6;
  const leanFireNumber = calculateFireNumber(leanSpending, swr);

  // Regular FIRE: current spending adjusted for retirement
  const retirementSpendingRate = inputs.retirementSpendingRate || DEFAULTS.spendingInRetirement;
  const regularSpending = currentAnnualSpending * retirementSpendingRate;
  const regularFireNumber = calculateFireNumber(regularSpending, swr);

  // Fat FIRE: high spending
  const fatSpending = inputs.fatAnnualSpending || currentAnnualSpending * 1.5;
  const fatFireNumber = calculateFireNumber(fatSpending, swr);

  // Barista FIRE: spending minus part-time income
  const partTimeIncome = inputs.partTimeAnnualIncome || 0;
  const baristaSpending = Math.max(0, regularSpending - partTimeIncome);
  const baristaFireNumber = calculateFireNumber(baristaSpending, swr);

  // Coast FIRE: what you need now to reach regular FIRE by target age
  const currentAge = inputs.currentAge || 30;
  const targetRetirementAge = inputs.targetRetirementAge || 65;
  const coastFireNumber = calculateCoastFireNumber(targetRetirementAge, currentAge, regularFireNumber, annualReturn);

  return {
    lean: Math.round(leanFireNumber),
    regular: Math.round(regularFireNumber),
    fat: Math.round(fatFireNumber),
    barista: Math.round(baristaFireNumber),
    coast: Math.round(coastFireNumber)
  };
}

// ============================================================================
// READINESS SCORING
// ============================================================================

/**
 * Calculate a FIRE readiness score (0-100) with detailed breakdown.
 * Factors: net worth ratio, savings rate, debt-to-asset ratio, time to FIRE.
 *
 * @param {Object} inputs - Input object with financial details
 * @returns {{score: number, components: {netWorthRatio: number, savingsRate: number, debtRatio: number, timeToFire: number}}}
 */
function calculateReadinessScore(inputs) {
  const swr = inputs.safeWithdrawalRate || DEFAULTS.safeWithdrawalRate;
  const annualReturn = inputs.annualReturn || DEFAULTS.annualReturn;

  // Calculate net worth
  const assets =
    (inputs.traditional401k || 0) +
    (inputs.rothIRA || 0) +
    (inputs.traditionalIRA || 0) +
    (inputs.taxableBrokerage || 0) +
    (inputs.cashEmergencyFund || 0) +
    (inputs.homeEquity || 0) +
    (inputs.otherAssets || 0);

  const liabilities =
    (inputs.mortgageBalance || 0) +
    (inputs.studentLoanBalance || 0) +
    (inputs.autoLoanBalance || 0) +
    (inputs.creditCardBalance || 0) +
    (inputs.otherDebtBalance || 0);

  const netWorth = assets - liabilities;

  // Calculate annual spending
  const essentialMonthly = inputs.monthlyEssentialExpenses || 0;
  const discretionaryMonthly = inputs.monthlyDiscretionaryExpenses || 0;
  const annualOneTime = inputs.annualOneTimeExpenses || 0;
  const currentAnnualSpending = (essentialMonthly + discretionaryMonthly) * 12 + annualOneTime;

  // Calculate annual savings
  const monthly401k = inputs.monthly401kContribution || 0;
  const annualRoth = inputs.annualRothContribution || 0;
  const monthlyBrokerage = inputs.monthlyBrokerageContribution || 0;
  const employerMatch = inputs.employerMatch || 0;
  const annualSavings = monthly401k * 12 + annualRoth + monthlyBrokerage * 12 + employerMatch * 12;

  // Score component 1: Net worth ratio (0-30 points)
  // How close to FIRE number relative to spending
  const fireNumber = calculateFireNumber(currentAnnualSpending, swr);
  const netWorthRatio = Math.min(1, Math.max(0, netWorth / fireNumber));
  const netWorthScore = netWorthRatio * 30;

  // Score component 2: Savings rate (0-30 points)
  // Annual savings as percentage of spending
  const savingsRate = currentAnnualSpending > 0 ? annualSavings / currentAnnualSpending : 0;
  const savingsRateScore = Math.min(30, savingsRate * 10 * 30);

  // Score component 3: Debt ratio (0-20 points)
  // Lower debt relative to assets is better
  const debtRatio = assets > 0 ? liabilities / assets : 0;
  const debtScore = Math.max(0, 20 * (1 - debtRatio));

  // Score component 4: Years to FIRE (0-20 points)
  // Inversely scored: fewer years = higher score
  const yearsToFire = calculateYearsToFire(netWorth, annualSavings, fireNumber, annualReturn);
  const yearsToFireScore = Math.max(0, 20 * Math.max(0, 1 - yearsToFire / 40));

  const totalScore = Math.round(netWorthScore + savingsRateScore + debtScore + yearsToFireScore);

  return {
    score: Math.min(100, totalScore),
    components: {
      netWorthRatio: Math.round(netWorthScore),
      savingsRate: Math.round(savingsRateScore),
      debtRatio: Math.round(debtScore),
      timeToFire: Math.round(yearsToFireScore)
    }
  };
}

// ============================================================================
// ACCOUNT TYPE HANDLING
// ============================================================================

/**
 * Calculate retirement withdrawals accounting for different account types and tax treatment.
 * Models tax-deferred, tax-free, and taxable accounts separately.
 *
 * @param {Object} accounts - Account balances {taxDeferred, taxFree, taxable}
 * @param {number} totalAnnualWithdrawal - Total amount needed
 * @param {number} retirementTaxRate - Tax rate on withdrawals from tax-deferred accounts
 * @returns {Object} Withdrawal breakdown {taxDeferred, taxFree, taxable, totalTaxes}
 */
function calculateWithdrawals(accounts, totalAnnualWithdrawal, retirementTaxRate = DEFAULTS.retirementTaxRate) {
  // Strategy: withdraw from taxable first, then tax-free, then tax-deferred
  const taxable = accounts.taxable || 0;
  const taxFree = accounts.taxFree || 0;
  const taxDeferred = accounts.taxDeferred || 0;

  let remaining = totalAnnualWithdrawal;
  let taxableDraw = 0;
  let taxFreeDraw = 0;
  let taxDeferredDraw = 0;
  let totalTaxes = 0;

  // Withdraw from taxable first
  taxableDraw = Math.min(remaining, taxable);
  remaining -= taxableDraw;

  // Then from tax-free
  taxFreeDraw = Math.min(remaining, taxFree);
  remaining -= taxFreeDraw;

  // Finally from tax-deferred
  taxDeferredDraw = Math.min(remaining, taxDeferred);
  totalTaxes = taxDeferredDraw * retirementTaxRate;

  return {
    taxable: Math.round(taxableDraw),
    taxFree: Math.round(taxFreeDraw),
    taxDeferred: Math.round(taxDeferredDraw),
    totalTaxes: Math.round(totalTaxes)
  };
}

// ============================================================================
// PUBLIC API
// ============================================================================

window.FireEngine = {
  // Core calculations
  calculateFireNumber,
  calculateYearsToFire,
  projectNetWorth,
  findCrossoverPoint,

  // Withdrawal strategies
  applyGuardrails,
  applyFloorCeiling,

  // Monte Carlo
  runMonteCarlo,

  // FIRE variants
  calculateFireVariants,
  calculateCoastFireNumber,

  // Readiness
  calculateReadinessScore,

  // Account types
  calculateWithdrawals,

  // Constants
  DEFAULTS
};
