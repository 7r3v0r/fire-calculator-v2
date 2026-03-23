/**
 * RetirementEngine - Advanced FIRE calculation engine for the Retirement Builder.
 * Extends concepts from FireEngine with spending phases, location adjustments,
 * healthcare bridge, Roth conversion ladder, Social Security adjustments,
 * dependent cost modeling, housing transitions, and tax-efficient drawdown.
 *
 * All functions are PURE: inputs -> outputs. No side effects, no DOM, no state.
 *
 * Depends on:
 *   - retirement-constants.json loaded as window.RetirementConstants (optional fallback)
 *   - col-index.json for location COL data (optional)
 */
window.RetirementEngine = (function () {

  // ---------------------------------------------------------------------------
  // INTERNAL CONSTANTS (fallbacks when retirement-constants.json is unavailable)
  // ---------------------------------------------------------------------------

  var DEFAULT_SPENDING_PHASES = [
    { label: 'Go-Go', startAge: null, endAge: 72, multiplier: 1.0 },
    { label: 'Slow-Go', startAge: 72, endAge: 82, multiplier: 0.8 },
    { label: 'No-Go', startAge: 82, endAge: null, multiplier: 0.6 }
  ];

  var FIRE_TYPE_MULTIPLIERS = {
    lean: 0.6,
    regular: 1.0,
    fat: 1.5,
    barista: 0.8,
    coast: 1.0
  };

  var SS_DEFAULTS = {
    earlyAge: 62,
    fullRetirementAge: 67,
    delayedAge: 70,
    earlyReduction: 0.70,
    delayedBonus: 1.24
  };

  var MEDICARE_ELIGIBILITY_AGE = 65;
  var MEDICARE_PART_B_PREMIUM = 174.70; // monthly, 2024

  var ACA_DEFAULTS = {
    fplSingle2024: 15060,
    fplPerAdditional: 5380,
    subsidyCliffMultiplier: 4.0,
    maxSubsidyIncomeSingle: 60240
  };

  var STANDARD_DEDUCTION = {
    single: 14600,
    marriedFilingJointly: 29200,
    headOfHousehold: 21900
  };

  var FEDERAL_TAX_BRACKETS = [
    { min: 0, max: 11600, rate: 0.10 },
    { min: 11600, max: 47150, rate: 0.12 },
    { min: 47150, max: 100525, rate: 0.22 },
    { min: 100525, max: 191950, rate: 0.24 },
    { min: 191950, max: 243725, rate: 0.32 },
    { min: 243725, max: 609350, rate: 0.35 },
    { min: 609350, max: Infinity, rate: 0.37 }
  ];

  var ROTH_SEASONING_YEARS = 5;
  var BARISTA_INCOME_DURATION = 10; // years of part-time income after retiring

  // Approximate ACA silver-plan benchmark premium per month by age band.
  // These are rough national averages used when location-specific data is absent.
  var ACA_BASE_PREMIUMS = {
    under30: 350,
    '30-39': 400,
    '40-49': 500,
    '50-59': 700,
    '60-64': 900
  };

  // ---------------------------------------------------------------------------
  // HELPER: safe numeric access
  // ---------------------------------------------------------------------------

  /**
   * Return a numeric value or a fallback.
   * @param {*} val
   * @param {number} fallback
   * @returns {number}
   */
  function num(val, fallback) {
    var n = Number(val);
    return isNaN(n) ? (fallback || 0) : n;
  }

  // ---------------------------------------------------------------------------
  // HELPER: federal tax calculation
  // ---------------------------------------------------------------------------

  /**
   * Calculate federal income tax on taxable income using progressive brackets.
   * @param {number} taxableIncome - Income after deductions
   * @param {Array} [brackets] - Optional custom bracket array
   * @returns {number} Total federal tax owed
   */
  function calculateFederalTax(taxableIncome, brackets) {
    brackets = brackets || FEDERAL_TAX_BRACKETS;
    if (taxableIncome <= 0) return 0;

    var tax = 0;
    for (var i = 0; i < brackets.length; i++) {
      var b = brackets[i];
      var upper = (b.max === null || b.max === Infinity) ? Infinity : b.max;
      if (taxableIncome <= b.min) break;
      var taxable = Math.min(taxableIncome, upper) - b.min;
      tax += taxable * b.rate;
    }
    return tax;
  }

  /**
   * Find the marginal tax bracket for a given taxable income.
   * @param {number} taxableIncome
   * @param {Array} [brackets]
   * @returns {number} Marginal rate (e.g. 0.22)
   */
  function findMarginalBracket(taxableIncome, brackets) {
    brackets = brackets || FEDERAL_TAX_BRACKETS;
    if (taxableIncome <= 0) return 0;
    for (var i = brackets.length - 1; i >= 0; i--) {
      if (taxableIncome > brackets[i].min) return brackets[i].rate;
    }
    return brackets[0].rate;
  }

  // ---------------------------------------------------------------------------
  // HELPER: ACA premium estimate
  // ---------------------------------------------------------------------------

  /**
   * Estimate a monthly ACA silver-plan benchmark premium for a given age.
   * Uses location supplemental data when available, otherwise national averages.
   * @param {number} age
   * @param {object} [locationSupplemental]
   * @returns {number} Monthly premium before subsidies
   */
  function estimateACAPremium(age, locationSupplemental) {
    if (locationSupplemental && locationSupplemental.acaBenchmarkPremium) {
      return num(locationSupplemental.acaBenchmarkPremium, 0);
    }
    if (age < 30) return ACA_BASE_PREMIUMS.under30;
    if (age < 40) return ACA_BASE_PREMIUMS['30-39'];
    if (age < 50) return ACA_BASE_PREMIUMS['40-49'];
    if (age < 60) return ACA_BASE_PREMIUMS['50-59'];
    return ACA_BASE_PREMIUMS['60-64'];
  }

  /**
   * Estimate ACA premium tax credit (subsidy) based on MAGI and FPL.
   * Subsidy only available when MAGI is between 100% and 400% FPL.
   * @param {number} magi - Modified Adjusted Gross Income
   * @param {number} benchmarkPremium - Annual benchmark premium
   * @param {number} [householdSize] - defaults to 1
   * @returns {number} Annual subsidy amount (may be 0)
   */
  function estimateACASubsidy(magi, benchmarkPremium, householdSize) {
    householdSize = householdSize || 1;
    var fpl = ACA_DEFAULTS.fplSingle2024 + Math.max(0, householdSize - 1) * ACA_DEFAULTS.fplPerAdditional;
    var fplMultiple = magi / fpl;

    // No subsidy below 100% FPL (Medicaid territory) or above 400% FPL
    if (fplMultiple < 1.0 || fplMultiple > ACA_DEFAULTS.subsidyCliffMultiplier) {
      return 0;
    }

    // Expected contribution percentage scales roughly 2% to 8.5% of income
    // Simplified linear interpolation across the 100-400% FPL range
    var minPct = 0.02;
    var maxPct = 0.085;
    var t = (fplMultiple - 1.0) / (ACA_DEFAULTS.subsidyCliffMultiplier - 1.0);
    var expectedContributionPct = minPct + t * (maxPct - minPct);
    var expectedContribution = magi * expectedContributionPct;

    var subsidy = Math.max(0, benchmarkPremium - expectedContribution);
    return subsidy;
  }

  // ---------------------------------------------------------------------------
  // HELPER: Social Security adjustment
  // ---------------------------------------------------------------------------

  /**
   * Adjust Social Security benefit for early or delayed claiming.
   * Full benefit assumed at full retirement age (FRA). Early claiming reduces,
   * delayed claiming increases via delayed retirement credits.
   * @param {number} monthlyBenefit - Benefit at FRA
   * @param {number} claimingAge - Age when benefits start
   * @param {object} [ssConfig] - Optional override of SS constants
   * @returns {number} Adjusted monthly benefit
   */
  function adjustSSBenefit(monthlyBenefit, claimingAge, ssConfig) {
    var ss = ssConfig || SS_DEFAULTS;
    if (claimingAge <= ss.earlyAge) {
      return monthlyBenefit * ss.earlyReduction;
    }
    if (claimingAge >= ss.delayedAge) {
      return monthlyBenefit * ss.delayedBonus;
    }
    if (claimingAge < ss.fullRetirementAge) {
      // Linear interpolation between early and full
      var earlyRange = ss.fullRetirementAge - ss.earlyAge;
      var yearsEarly = ss.fullRetirementAge - claimingAge;
      var fraction = yearsEarly / earlyRange;
      var adjustFactor = 1.0 - fraction * (1.0 - ss.earlyReduction);
      return monthlyBenefit * adjustFactor;
    }
    // Between full and delayed
    var delayRange = ss.delayedAge - ss.fullRetirementAge;
    var yearsDelayed = claimingAge - ss.fullRetirementAge;
    var fraction2 = yearsDelayed / delayRange;
    var adjustFactor2 = 1.0 + fraction2 * (ss.delayedBonus - 1.0);
    return monthlyBenefit * adjustFactor2;
  }

  // ---------------------------------------------------------------------------
  // PUBLIC API
  // ---------------------------------------------------------------------------

  return {

    // =========================================================================
    // calculateRealReturn
    // =========================================================================

    /**
     * Calculate real (inflation-adjusted) return using the Fisher equation.
     * @param {number} nominalReturn - Nominal annual return (e.g. 0.07)
     * @param {number} inflation - Annual inflation rate (e.g. 0.03)
     * @returns {number} Real return rate
     */
    calculateRealReturn: function (nominalReturn, inflation) {
      nominalReturn = num(nominalReturn, 0);
      inflation = num(inflation, 0);
      if (1 + inflation === 0) return 0;
      return (1 + nominalReturn) / (1 + inflation) - 1;
    },

    // =========================================================================
    // getFireTypeMultiplier
    // =========================================================================

    /**
     * Get the expense multiplier for a given FIRE type.
     * Lean = 60%, Regular = 100%, Fat = 150%, Barista = 80%, Coast = 100%.
     * @param {string} fireType - One of 'lean', 'regular', 'fat', 'barista', 'coast'
     * @returns {number} Multiplier applied to base retirement expenses
     */
    getFireTypeMultiplier: function (fireType) {
      return FIRE_TYPE_MULTIPLIERS[fireType] || 1.0;
    },

    // =========================================================================
    // calculateTotalInvested
    // =========================================================================

    /**
     * Calculate total invested assets across all account types (excluding cash).
     * @param {object} inputs - Must contain balance fields for each account type
     * @returns {number} Sum of all investment account balances
     */
    calculateTotalInvested: function (inputs) {
      return num(inputs.balance401k) +
        num(inputs.balanceTraditionalIRA) +
        num(inputs.balanceRothIRA) +
        num(inputs.balanceHSA) +
        num(inputs.balanceTaxable);
    },

    // =========================================================================
    // getSpendingPhase
    // =========================================================================

    /**
     * Get the spending phase for a given age.
     * Phases model the common "Go-Go / Slow-Go / No-Go" retirement spending
     * pattern where spending typically decreases with age.
     * @param {number} age - Current age to evaluate
     * @param {object} inputs - Must contain targetRetirementAge, lifeExpectancy,
     *   and optionally spendingPhases array
     * @returns {object|null} { label: string, multiplier: number } or null
     */
    getSpendingPhase: function (age, inputs) {
      var phases = inputs.spendingPhases || DEFAULT_SPENDING_PHASES;
      var retAge = num(inputs.targetRetirementAge, 55);
      var lifeExp = num(inputs.lifeExpectancy, 90);

      for (var i = 0; i < phases.length; i++) {
        var p = phases[i];
        var start = (p.startAge === null || p.startAge === 'retirement') ? retAge : num(p.startAge, retAge);
        var end = (p.endAge === null || p.endAge === 'lifeExpectancy') ? (lifeExp + 1) : num(p.endAge, lifeExp + 1);
        if (age >= start && age < end) {
          return { label: p.label, multiplier: num(p.multiplier, 1.0) };
        }
      }
      // Fallback to last phase
      var last = phases[phases.length - 1];
      return { label: last.label, multiplier: num(last.multiplier, 0.6) };
    },

    // =========================================================================
    // calculateFIRENumber
    // =========================================================================

    /**
     * Calculate the FIRE number adjusted for location COL and FIRE type.
     *
     * Base calculation: annualExpensesRetirement * fireTypeMultiplier / SWR
     *
     * COL adjustment: if locationData has a cost_of_living_plus_rent_index the
     * expenses are scaled by (index / 100) since the index uses 100 as baseline.
     *
     * Barista FIRE: reduces required portfolio withdrawals by expected part-time
     * income, meaning a smaller nest egg is needed.
     *
     * Coast FIRE: returns the present value needed TODAY that will compound to
     * the full FIRE number by the target retirement age, assuming zero additional
     * contributions.
     *
     * @param {object} inputs - From RetirementStore.getAll()
     * @param {object} [locationData] - Entry from col-index.json (optional)
     * @returns {number} Adjusted FIRE number
     */
    calculateFIRENumber: function (inputs, locationData) {
      var swr = num(inputs.safeWithdrawalRate, 0.04);
      if (swr <= 0) swr = 0.04;

      var baseExpenses = num(inputs.annualExpensesRetirement, num(inputs.annualExpenses, 40000));
      var fireType = inputs.fireType || 'regular';
      var multiplier = this.getFireTypeMultiplier(fireType);
      var adjustedExpenses = baseExpenses * multiplier;

      // Apply COL adjustment
      if (locationData && locationData.cost_of_living_plus_rent_index) {
        adjustedExpenses *= locationData.cost_of_living_plus_rent_index / 100;
      }

      // Barista FIRE: part-time income offsets required withdrawals
      if (fireType === 'barista') {
        var ptIncome = num(inputs.partTimeIncome, 0);
        adjustedExpenses = Math.max(0, adjustedExpenses - ptIncome);
      }

      var fireNumber = adjustedExpenses / swr;

      // Coast FIRE: present-value the fire number back to today
      if (fireType === 'coast') {
        var realReturn = this.calculateRealReturn(
          num(inputs.expectedReturn, num(inputs.annualReturn, 0.07)),
          num(inputs.inflationRate, num(inputs.inflation, 0.03))
        );
        var yearsToRetirement = num(inputs.targetRetirementAge, 55) - num(inputs.currentAge, 30);
        if (yearsToRetirement > 0 && realReturn > 0) {
          fireNumber = fireNumber / Math.pow(1 + realReturn, yearsToRetirement);
        }
      }

      return Math.max(0, fireNumber);
    },

    // =========================================================================
    // calculateYearsToFIRE
    // =========================================================================

    /**
     * Calculate years to FIRE with advanced inputs including salary growth,
     * employer match, and COL-adjusted FIRE number.
     * @param {object} inputs - From RetirementStore.getAll()
     * @param {object} [locationData] - COL data (optional)
     * @returns {number} Fractional years to reach FIRE number (Infinity if unreachable)
     */
    calculateYearsToFIRE: function (inputs, locationData) {
      var fireNumber = this.calculateFIRENumber(inputs, locationData);
      var portfolio = this.calculateTotalInvested(inputs);
      var realReturn = this.calculateRealReturn(
        num(inputs.expectedReturn, num(inputs.annualReturn, 0.07)),
        num(inputs.inflationRate, num(inputs.inflation, 0.03))
      );
      var annualSavings = num(inputs.monthlySavings, 0) * 12;
      var employerMatch = num(inputs.annualIncome, 0) * num(inputs.employerMatchPct, 0);
      var salaryGrowthRate = num(inputs.salaryGrowthRate, 0);

      if (portfolio >= fireNumber) return 0;
      if (annualSavings + employerMatch <= 0 && realReturn <= 0) return Infinity;

      var year = 0;
      var MAX_ITER = 200;
      while (portfolio < fireNumber && year < MAX_ITER) {
        var salaryMult = Math.pow(1 + salaryGrowthRate, year);
        var totalSavings = (annualSavings + employerMatch) * salaryMult;
        portfolio = portfolio * (1 + realReturn) + totalSavings;
        year++;
      }

      return year >= MAX_ITER ? Infinity : year;
    },

    // =========================================================================
    // calculateCoastFIRE
    // =========================================================================

    /**
     * Calculate Coast FIRE number: the amount needed today that grows to the
     * full FIRE number by the target retirement age with zero additional
     * contributions.
     * @param {object} inputs - From RetirementStore.getAll()
     * @param {object} [locationData] - COL data (optional)
     * @returns {number} Present-value amount needed today
     */
    calculateCoastFIRE: function (inputs, locationData) {
      // For coast calculation we need the REGULAR fire number (not the coast-adjusted one)
      var savedType = inputs.fireType;
      var regularInputs = {};
      for (var k in inputs) {
        if (inputs.hasOwnProperty(k)) regularInputs[k] = inputs[k];
      }
      regularInputs.fireType = 'regular';
      var fireNumber = this.calculateFIRENumber(regularInputs, locationData);

      var realReturn = this.calculateRealReturn(
        num(inputs.expectedReturn, num(inputs.annualReturn, 0.07)),
        num(inputs.inflationRate, num(inputs.inflation, 0.03))
      );
      var yearsToRetirement = num(inputs.targetRetirementAge, 55) - num(inputs.currentAge, 30);

      if (yearsToRetirement <= 0 || realReturn <= 0) return fireNumber;
      return fireNumber / Math.pow(1 + realReturn, yearsToRetirement);
    },

    // =========================================================================
    // calculateMonthlyWithdrawal
    // =========================================================================

    /**
     * Calculate the expected monthly withdrawal amount in retirement based on
     * the FIRE number and safe withdrawal rate.
     * @param {object} inputs - From RetirementStore.getAll()
     * @param {object} [locationData] - COL data (optional)
     * @returns {number} Monthly withdrawal in today's dollars
     */
    calculateMonthlyWithdrawal: function (inputs, locationData) {
      var fireNumber = this.calculateFIRENumber(inputs, locationData);
      var swr = num(inputs.safeWithdrawalRate, 0.04);
      return (fireNumber * swr) / 12;
    },

    // =========================================================================
    // projectPortfolio
    // =========================================================================

    /**
     * Project portfolio year-by-year from current age to life expectancy.
     * This is the core projection engine that handles:
     *   - Accumulation phase (contributions + employer match + growth)
     *   - Transition at target retirement age
     *   - Decumulation phase (withdrawals adjusted for spending phase)
     *   - Go-Go / Slow-Go / No-Go spending phase multipliers
     *   - Social Security income starting at claiming age
     *   - Dependent costs dropping off at dependent drop-off age
     *   - Mortgage disappearing at payoff age
     *   - Part-time income for Barista FIRE (limited duration)
     *
     * All values are in real (inflation-adjusted) dollars.
     *
     * @param {object} inputs - From RetirementStore.getAll()
     * @param {object} [locationData] - Entry from col-index.json (optional)
     * @returns {Array<object>} Array of yearly projection objects
     *
     * Each projection object contains:
     *   age {number}                  - Age for this year
     *   year {number}                 - 0-indexed year from start
     *   phase {string}                - 'accumulation' | 'go-go' | 'slow-go' | 'no-go'
     *   portfolioValue {number}       - End-of-year portfolio balance
     *   contributions {number}        - Total contributions (0 in retirement)
     *   withdrawals {number}          - Amount withdrawn from portfolio (0 during accumulation)
     *   expenses {number}             - Total expenses (adjusted for phase + dependents + housing)
     *   socialSecurityIncome {number}  - SS income (0 until claiming age)
     *   partTimeIncome {number}        - Part-time / barista income (0 if not applicable)
     *   dependentCosts {number}        - Annual dependent costs (0 after drop-off age)
     *   housingCost {number}           - Annual housing cost (adjusted after mortgage payoff)
     *   investmentGrowth {number}      - Dollar growth from investments
     *   netIncome {number}             - All income minus all expenses for the year
     *   isRetired {boolean}            - Whether this year is in the retirement phase
     */
    projectPortfolio: function (inputs, locationData) {
      var results = [];
      var realReturn = this.calculateRealReturn(
        num(inputs.expectedReturn, num(inputs.annualReturn, 0.07)),
        num(inputs.inflationRate, num(inputs.inflation, 0.03))
      );
      var portfolio = this.calculateTotalInvested(inputs);

      var currentAge = num(inputs.currentAge, 30);
      var retirementAge = num(inputs.targetRetirementAge, 55);
      var lifeExpectancy = num(inputs.lifeExpectancy, 90);
      var fireType = inputs.fireType || 'regular';
      var fireTypeMult = this.getFireTypeMultiplier(fireType);

      // Base annual expenses in retirement
      var baseExpenses = num(inputs.annualExpensesRetirement, num(inputs.annualExpenses, 40000));

      // COL adjustment factor
      var colFactor = 1.0;
      if (locationData && locationData.cost_of_living_plus_rent_index) {
        colFactor = locationData.cost_of_living_plus_rent_index / 100;
      }

      // Accumulation inputs
      var annualSavings = num(inputs.monthlySavings, 0) * 12;
      var annualIncome = num(inputs.annualIncome, 0);
      var employerMatchPct = num(inputs.employerMatchPct, 0);
      var salaryGrowthRate = num(inputs.salaryGrowthRate, 0);

      // Dependent info
      var dependentCount = num(inputs.dependentCount, 0);
      var dependentMonthlyCost = num(inputs.dependentMonthlyCost, 500);
      var dependentDropoffAge = num(inputs.dependentDropoffAge, 22);

      // Housing info
      var monthlyHousingCost = num(inputs.monthlyHousingCost, 0);
      var housingType = inputs.housingType || 'rent'; // 'rent' or 'own'
      var mortgagePayoffAge = num(inputs.mortgagePayoffAge, 55);
      // After mortgage payoff, housing cost drops to ~30% (property tax + insurance)
      var postMortgageRatio = num(inputs.postMortgageRatio, 0.30);

      // Social Security
      var includeSS = !!inputs.includeSocialSecurity;
      var ssClaimingAge = num(inputs.ssClaimingAge, 67);
      var ssMonthlyBenefit = num(inputs.ssMonthlyBenefit, 0); // benefit at FRA

      // Barista / part-time income
      var partTimeIncome = num(inputs.partTimeIncome, 0);

      for (var age = currentAge; age <= lifeExpectancy; age++) {
        var year = age - currentAge;
        var isRetired = age >= retirementAge;

        if (!isRetired) {
          // ---- ACCUMULATION PHASE ----
          var salaryMult = Math.pow(1 + salaryGrowthRate, year);
          var adjustedSavings = annualSavings * salaryMult;
          var employerMatch = annualIncome * salaryMult * employerMatchPct;
          var totalContributions = adjustedSavings + employerMatch;

          var growth = portfolio * realReturn;
          portfolio += growth + totalContributions;

          results.push({
            age: age,
            year: year,
            phase: 'accumulation',
            portfolioValue: Math.max(0, portfolio),
            contributions: totalContributions,
            withdrawals: 0,
            expenses: 0,
            socialSecurityIncome: 0,
            partTimeIncome: 0,
            dependentCosts: 0,
            housingCost: 0,
            investmentGrowth: growth,
            netIncome: totalContributions,
            isRetired: false
          });
        } else {
          // ---- DECUMULATION PHASE ----

          // Spending phase multiplier
          var phase = this.getSpendingPhase(age, inputs);
          var phaseMult = phase ? phase.multiplier : 1.0;

          // Core expenses adjusted for FIRE type, COL, and spending phase
          var yearExpenses = baseExpenses * fireTypeMult * colFactor * phaseMult;

          // Dependent costs (drop off when dependents age out)
          // We compute dependent drop-off relative to the dependent's age,
          // approximated as: dependents cost until user reaches a certain age.
          var depCosts = 0;
          if (dependentCount > 0 && age < dependentDropoffAge + currentAge) {
            // Simple model: dependents present if user age < dropoff threshold
            // More precisely: dropoffAge is the age of the USER when dependents leave
            depCosts = dependentCount * dependentMonthlyCost * 12;
          }
          // If the input uses dependentDropoffAge as the user's age directly
          if (dependentCount > 0 && inputs.dependentDropoffAgeIsUserAge && age < dependentDropoffAge) {
            depCosts = dependentCount * dependentMonthlyCost * 12;
          }
          // Fallback: treat dependentDropoffAge as user's age at which costs stop
          if (dependentCount > 0 && !inputs.dependentDropoffAgeIsUserAge) {
            depCosts = (age < (currentAge + dependentDropoffAge - 18))
              ? dependentCount * dependentMonthlyCost * 12
              : 0;
            // Simpler default: if dependentDropoffAge looks like it's already a
            // user-age (>= currentAge), use it directly
            if (dependentDropoffAge >= currentAge) {
              depCosts = (age < dependentDropoffAge)
                ? dependentCount * dependentMonthlyCost * 12
                : 0;
            }
          }

          // Housing cost
          var housingCost = monthlyHousingCost * 12;
          if (housingType === 'own' && age >= mortgagePayoffAge) {
            housingCost = monthlyHousingCost * 12 * postMortgageRatio;
          }

          // Social Security income
          var ssIncome = 0;
          if (includeSS && ssMonthlyBenefit > 0 && age >= ssClaimingAge) {
            var adjustedMonthly = adjustSSBenefit(ssMonthlyBenefit, ssClaimingAge);
            ssIncome = adjustedMonthly * 12;
          }

          // Part-time income (Barista FIRE only, limited duration)
          var ptIncome = 0;
          if (fireType === 'barista' && partTimeIncome > 0) {
            var yearsRetired = age - retirementAge;
            if (yearsRetired < BARISTA_INCOME_DURATION) {
              ptIncome = partTimeIncome;
            }
          }

          // Total expenses and income
          var totalExpenses = yearExpenses + depCosts + housingCost;
          var totalIncome = ssIncome + ptIncome;
          var requiredWithdrawal = Math.max(0, totalExpenses - totalIncome);

          var growth2 = portfolio * realReturn;
          portfolio += growth2 - requiredWithdrawal;

          // Determine phase label
          var phaseLabel = phase ? phase.label.toLowerCase().replace(/ /g, '-') : 'retirement';
          // Normalize: "go-go", "slow-go", "no-go"
          if (phaseLabel === 'go-go' || phaseLabel === 'slow-go' || phaseLabel === 'no-go') {
            // already correct
          }

          results.push({
            age: age,
            year: year,
            phase: phaseLabel,
            portfolioValue: Math.max(0, portfolio),
            contributions: 0,
            withdrawals: requiredWithdrawal,
            expenses: totalExpenses,
            socialSecurityIncome: ssIncome,
            partTimeIncome: ptIncome,
            dependentCosts: depCosts,
            housingCost: housingCost,
            investmentGrowth: growth2,
            netIncome: totalIncome - totalExpenses,
            isRetired: true
          });
        }
      }

      return results;
    },

    // =========================================================================
    // generateNormalReturn
    // =========================================================================

    /**
     * Generate a random return from a normal distribution using the
     * Box-Muller transform.
     * @param {number} mean - Expected mean return
     * @param {number} stdDev - Standard deviation of returns
     * @returns {number} A single random return sample
     */
    generateNormalReturn: function (mean, stdDev) {
      var u1 = Math.random();
      var u2 = Math.random();
      // Avoid log(0)
      while (u1 === 0) u1 = Math.random();
      var z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      return mean + z * stdDev;
    },

    // =========================================================================
    // runMonteCarloSimulation
    // =========================================================================

    /**
     * Run Monte Carlo simulation with advanced retirement inputs.
     * Simulates random market returns across both accumulation and decumulation
     * phases, incorporating spending phases, Social Security, and barista income.
     *
     * @param {object} inputs - From RetirementStore.getAll()
     * @param {object} [locationData] - COL data (optional)
     * @param {number} [runs=1000] - Number of simulation runs
     * @returns {object} Results object containing:
     *   successRate {number}    - Fraction of runs where portfolio survived (0-1)
     *   percentiles {object}    - { p10, p25, p50, p75, p90 } final portfolio values
     *   runs {number}           - Total simulation runs
     *   successes {number}      - Count of successful runs
     */
    runMonteCarloSimulation: function (inputs, locationData, runs) {
      runs = runs || 1000;

      var startingPortfolio = this.calculateTotalInvested(inputs);
      var currentAge = num(inputs.currentAge, 30);
      var retirementAge = num(inputs.targetRetirementAge, 55);
      var lifeExpectancy = num(inputs.lifeExpectancy, 90);
      var yearsToRetirement = Math.max(0, retirementAge - currentAge);
      var yearsInRetirement = Math.max(0, lifeExpectancy - retirementAge);
      var totalYears = yearsToRetirement + yearsInRetirement;

      if (totalYears <= 0) {
        return { successRate: 1, percentiles: { p10: 0, p25: 0, p50: 0, p75: 0, p90: 0 }, runs: runs, successes: runs };
      }

      var annualSavings = num(inputs.monthlySavings, 0) * 12;
      var annualIncome = num(inputs.annualIncome, 0);
      var employerMatchPct = num(inputs.employerMatchPct, 0);
      var employerMatch = annualIncome * employerMatchPct;
      var salaryGrowthRate = num(inputs.salaryGrowthRate, 0);
      var inflationRate = num(inputs.inflationRate, num(inputs.inflation, 0.03));
      var fireType = inputs.fireType || 'regular';
      var fireTypeMult = this.getFireTypeMultiplier(fireType);

      var baseExpenses = num(inputs.annualExpensesRetirement, num(inputs.annualExpenses, 40000));
      var colFactor = 1.0;
      if (locationData && locationData.cost_of_living_plus_rent_index) {
        colFactor = locationData.cost_of_living_plus_rent_index / 100;
      }

      var includeSS = !!inputs.includeSocialSecurity;
      var ssClaimingAge = num(inputs.ssClaimingAge, 67);
      var ssMonthlyBenefit = num(inputs.ssMonthlyBenefit, 0);
      var ssAnnual = 0;
      if (includeSS && ssMonthlyBenefit > 0) {
        ssAnnual = adjustSSBenefit(ssMonthlyBenefit, ssClaimingAge) * 12;
      }

      var partTimeIncome = num(inputs.partTimeIncome, 0);

      var historicalMean = 0.105;
      var historicalStdDev = 0.175;

      var successes = 0;
      var finalValues = [];

      for (var run = 0; run < runs; run++) {
        var portfolio = startingPortfolio;
        var survived = true;

        for (var y = 0; y < totalYears; y++) {
          var age = currentAge + y;
          var randomReturn = this.generateNormalReturn(historicalMean, historicalStdDev) - inflationRate;

          if (y < yearsToRetirement) {
            // Accumulation
            var salaryMult = Math.pow(1 + salaryGrowthRate, y);
            var totalSav = (annualSavings + employerMatch) * salaryMult;
            portfolio = portfolio * (1 + randomReturn) + totalSav;
          } else {
            // Decumulation
            var phase = this.getSpendingPhase(age, inputs);
            var phaseMult = phase ? phase.multiplier : 1.0;
            var expenses = baseExpenses * fireTypeMult * colFactor * phaseMult;

            var ssInc = 0;
            if (includeSS && age >= ssClaimingAge) {
              ssInc = ssAnnual;
            }

            var ptInc = 0;
            if (fireType === 'barista' && partTimeIncome > 0 && (age - retirementAge) < BARISTA_INCOME_DURATION) {
              ptInc = partTimeIncome;
            }

            var withdrawal = Math.max(0, expenses - ssInc - ptInc);
            portfolio = portfolio * (1 + randomReturn) - withdrawal;
          }

          if (portfolio <= 0) {
            survived = false;
            portfolio = 0;
            break;
          }
        }

        if (survived && portfolio > 0) successes++;
        finalValues.push(portfolio);
      }

      finalValues.sort(function (a, b) { return a - b; });

      return {
        successRate: successes / runs,
        percentiles: {
          p10: finalValues[Math.floor(runs * 0.10)],
          p25: finalValues[Math.floor(runs * 0.25)],
          p50: finalValues[Math.floor(runs * 0.50)],
          p75: finalValues[Math.floor(runs * 0.75)],
          p90: finalValues[Math.floor(runs * 0.90)]
        },
        runs: runs,
        successes: successes
      };
    },

    // =========================================================================
    // calculateHealthcareBridge
    // =========================================================================

    /**
     * Calculate healthcare bridge costs from early retirement age to Medicare
     * eligibility at 65. Models ACA marketplace premiums, subsidy estimates
     * based on MAGI from portfolio withdrawals, HSA depletion, and transition
     * to Medicare.
     *
     * @param {object} inputs - From RetirementStore.getAll()
     * @param {object} [locationSupplemental] - From col-supplemental.json (optional).
     *   May contain acaBenchmarkPremium for location-specific pricing.
     * @returns {Array<object>} Year-by-year healthcare cost breakdown
     *
     * Each entry contains:
     *   age {number}              - User's age for this year
     *   premium {number}          - Annual gross premium (ACA or Medicare)
     *   estimatedSubsidy {number}  - Annual ACA subsidy (0 after 65)
     *   netCost {number}           - Out-of-pocket premium cost
     *   hsaWithdrawal {number}     - Amount drawn from HSA to cover costs
     *   hsaRemaining {number}      - HSA balance at end of year
     *   cumulativeTotal {number}   - Running total of net costs
     *   source {string}            - 'aca' | 'medicare' | 'employer' (if still working)
     */
    calculateHealthcareBridge: function (inputs, locationSupplemental) {
      var results = [];
      var retirementAge = num(inputs.targetRetirementAge, 55);
      var lifeExpectancy = num(inputs.lifeExpectancy, 90);
      var currentAge = num(inputs.currentAge, 30);
      var hsaBalance = num(inputs.balanceHSA, 0);
      var swr = num(inputs.safeWithdrawalRate, 0.04);
      var fireType = inputs.fireType || 'regular';
      var fireTypeMult = this.getFireTypeMultiplier(fireType);
      var baseExpenses = num(inputs.annualExpensesRetirement, num(inputs.annualExpenses, 40000));
      var partTimeIncome = num(inputs.partTimeIncome, 0);
      var householdSize = num(inputs.householdSize, 1);

      var cumulativeTotal = 0;
      var startAge = Math.max(retirementAge, currentAge);

      for (var age = startAge; age <= lifeExpectancy; age++) {
        var premium = 0;
        var subsidy = 0;
        var source = 'aca';

        if (age >= MEDICARE_ELIGIBILITY_AGE) {
          // Medicare Part B premium + supplemental estimate
          premium = MEDICARE_PART_B_PREMIUM * 12;
          // Add ~$150/mo for Medigap/supplement estimate
          premium += 150 * 12;
          subsidy = 0;
          source = 'medicare';
        } else if (age >= retirementAge) {
          // ACA marketplace premium
          var monthlyPremium = estimateACAPremium(age, locationSupplemental);
          premium = monthlyPremium * 12 * Math.max(1, householdSize);

          // Estimate MAGI from withdrawals for subsidy calculation.
          // MAGI approximation: base expenses for the year (what they'll withdraw)
          var estimatedMAGI = baseExpenses * fireTypeMult;
          // Add barista income if applicable
          if (fireType === 'barista' && (age - retirementAge) < BARISTA_INCOME_DURATION) {
            estimatedMAGI += partTimeIncome;
          }

          subsidy = estimateACASubsidy(estimatedMAGI, premium, householdSize);
          source = 'aca';
        } else {
          // Still working, employer coverage assumed
          source = 'employer';
          premium = 0;
          subsidy = 0;
        }

        var netCost = Math.max(0, premium - subsidy);

        // Draw from HSA first to cover net cost
        var hsaWithdrawal = 0;
        if (hsaBalance > 0 && netCost > 0) {
          hsaWithdrawal = Math.min(hsaBalance, netCost);
          hsaBalance -= hsaWithdrawal;
        }

        cumulativeTotal += netCost;

        results.push({
          age: age,
          premium: Math.round(premium),
          estimatedSubsidy: Math.round(subsidy),
          netCost: Math.round(netCost),
          hsaWithdrawal: Math.round(hsaWithdrawal),
          hsaRemaining: Math.round(Math.max(0, hsaBalance)),
          cumulativeTotal: Math.round(cumulativeTotal),
          source: source
        });
      }

      return results;
    },

    // =========================================================================
    // calculateRothLadder
    // =========================================================================

    /**
     * Calculate a Roth conversion ladder plan for tax-efficient access to
     * traditional retirement accounts before age 59.5.
     *
     * Strategy: Begin converting traditional IRA/401k funds to Roth IRA during
     * the low-income early retirement years. Each conversion must "season" for
     * 5 years before the principal can be withdrawn penalty-free. Conversions
     * are sized to fill up the standard deduction and the lowest tax brackets
     * to minimize tax impact.
     *
     * @param {object} inputs - From RetirementStore.getAll()
     * @returns {Array<object>} Year-by-year conversion plan
     *
     * Each entry contains:
     *   year {number}              - Calendar year offset from start
     *   age {number}               - User's age
     *   conversionAmount {number}  - Amount converted from Traditional to Roth
     *   taxOnConversion {number}   - Estimated federal tax on the conversion
     *   marginalRate {number}      - Marginal tax bracket for this conversion
     *   availableYear {number}     - Year offset when this conversion is penalty-free
     *   availableAge {number}      - Age when this conversion is penalty-free
     *   traditionalRemaining {number} - Remaining traditional balance
     *   rothBalance {number}       - Roth balance after conversion
     *   notes {string}             - Human-readable description
     */
    calculateRothLadder: function (inputs) {
      var results = [];
      var currentAge = num(inputs.currentAge, 30);
      var retirementAge = num(inputs.targetRetirementAge, 55);
      var lifeExpectancy = num(inputs.lifeExpectancy, 90);
      var filingStatus = inputs.filingStatus || 'single';

      var traditionalBalance = num(inputs.balance401k, 0) + num(inputs.balanceTraditionalIRA, 0);
      var rothBalance = num(inputs.balanceRothIRA, 0);

      // Standard deduction for filing status
      var stdDeduction = STANDARD_DEDUCTION[filingStatus] || STANDARD_DEDUCTION.single;

      // Start conversions at the later of current age or 5 years before retirement
      var conversionStartAge = Math.max(currentAge, retirementAge - ROTH_SEASONING_YEARS);

      // Other income during conversion years (impacts optimal conversion amount)
      var ssClaimingAge = num(inputs.ssClaimingAge, 67);
      var ssMonthlyBenefit = num(inputs.ssMonthlyBenefit, 0);
      var includeSS = !!inputs.includeSocialSecurity;
      var partTimeIncome = num(inputs.partTimeIncome, 0);
      var fireType = inputs.fireType || 'regular';

      // Run conversions from start age through retirement + several years
      // (typically you keep converting as long as you're in low brackets)
      var conversionEndAge = Math.min(lifeExpectancy, Math.max(retirementAge + 15, 70));

      for (var age = conversionStartAge; age <= conversionEndAge; age++) {
        if (traditionalBalance <= 0) break;

        var yearOffset = age - currentAge;
        var isRetired = age >= retirementAge;

        // Estimate other taxable income for this year
        var otherIncome = 0;
        if (includeSS && ssMonthlyBenefit > 0 && age >= ssClaimingAge) {
          // Up to 85% of SS may be taxable
          otherIncome += adjustSSBenefit(ssMonthlyBenefit, ssClaimingAge) * 12 * 0.85;
        }
        if (fireType === 'barista' && isRetired && (age - retirementAge) < BARISTA_INCOME_DURATION) {
          otherIncome += partTimeIncome;
        }

        // Optimal conversion: fill up to end of 12% bracket after deductions
        // Taxable income target = top of 12% bracket = $47,150 (single)
        var targetTaxableIncome = FEDERAL_TAX_BRACKETS[1].max; // end of 12% bracket
        var roomForConversion = Math.max(0, targetTaxableIncome + stdDeduction - otherIncome);

        // Don't convert more than available
        var conversionAmount = Math.min(roomForConversion, traditionalBalance);

        if (conversionAmount <= 0) {
          // No room for conversion this year, but still record it
          results.push({
            year: yearOffset,
            age: age,
            conversionAmount: 0,
            taxOnConversion: 0,
            marginalRate: 0,
            availableYear: yearOffset + ROTH_SEASONING_YEARS,
            availableAge: age + ROTH_SEASONING_YEARS,
            traditionalRemaining: Math.round(traditionalBalance),
            rothBalance: Math.round(rothBalance),
            notes: 'No conversion room (other income fills brackets)'
          });
          continue;
        }

        // Calculate tax on conversion
        var taxableIncome = otherIncome + conversionAmount - stdDeduction;
        taxableIncome = Math.max(0, taxableIncome);
        var totalTax = calculateFederalTax(taxableIncome);
        // Tax specifically on the conversion portion (marginal)
        var taxableWithout = Math.max(0, otherIncome - stdDeduction);
        var taxWithout = calculateFederalTax(taxableWithout);
        var conversionTax = totalTax - taxWithout;
        var marginalRate = findMarginalBracket(taxableIncome);

        traditionalBalance -= conversionAmount;
        rothBalance += conversionAmount;

        var availableAge2 = age + ROTH_SEASONING_YEARS;
        var notes = '';
        if (age < retirementAge) {
          notes = 'Pre-retirement conversion (building ladder)';
        } else if (availableAge2 <= age + 1) {
          notes = 'Conversion available immediately (already seasoned)';
        } else {
          notes = 'Available penalty-free at age ' + availableAge2;
        }

        results.push({
          year: yearOffset,
          age: age,
          conversionAmount: Math.round(conversionAmount),
          taxOnConversion: Math.round(conversionTax),
          marginalRate: marginalRate,
          availableYear: yearOffset + ROTH_SEASONING_YEARS,
          availableAge: availableAge2,
          traditionalRemaining: Math.round(Math.max(0, traditionalBalance)),
          rothBalance: Math.round(rothBalance),
          notes: notes
        });
      }

      return results;
    },

    // =========================================================================
    // calculateDrawdownStrategy
    // =========================================================================

    /**
     * Calculate tax-efficient drawdown order year by year through retirement.
     *
     * Standard withdrawal order:
     *   1. Taxable brokerage accounts (most flexible, favorable cap gains rates)
     *   2. Traditional IRA / 401k (taxed as ordinary income, required before Roth)
     *   3. Roth IRA (tax-free, grows tax-free, best to preserve longest)
     *   4. HSA (tax-free for medical expenses, otherwise taxed as income)
     *
     * Social Security and barista income are layered in as available.
     * Roth conversions from the ladder are applied during the traditional phase.
     *
     * @param {object} inputs - From RetirementStore.getAll()
     * @returns {Array<object>} Year-by-year drawdown plan
     *
     * Each entry contains:
     *   age {number}              - User's age
     *   year {number}             - Year offset from current age
     *   totalNeeded {number}      - Total withdrawal needed from portfolio
     *   sources {Array<object>}   - Ordered list of { source, amount }
     *     source: 'social_security' | 'barista' | 'taxable' | 'traditional' | 'roth' | 'hsa'
     *   taxableIncome {number}    - Estimated taxable income for the year
     *   taxBracket {number}       - Marginal federal tax bracket
     *   taxesPaid {number}        - Estimated federal taxes
     *   accountBalances {object}  - { taxable, traditional, roth, hsa } end-of-year
     */
    calculateDrawdownStrategy: function (inputs) {
      var results = [];
      var currentAge = num(inputs.currentAge, 30);
      var retirementAge = num(inputs.targetRetirementAge, 55);
      var lifeExpectancy = num(inputs.lifeExpectancy, 90);
      var filingStatus = inputs.filingStatus || 'single';
      var stdDeduction = STANDARD_DEDUCTION[filingStatus] || STANDARD_DEDUCTION.single;

      var fireType = inputs.fireType || 'regular';
      var fireTypeMult = this.getFireTypeMultiplier(fireType);
      var baseExpenses = num(inputs.annualExpensesRetirement, num(inputs.annualExpenses, 40000));
      var swr = num(inputs.safeWithdrawalRate, 0.04);
      var realReturn = this.calculateRealReturn(
        num(inputs.expectedReturn, num(inputs.annualReturn, 0.07)),
        num(inputs.inflationRate, num(inputs.inflation, 0.03))
      );

      // Account balances
      var taxable = num(inputs.balanceTaxable, 0);
      var traditional = num(inputs.balance401k, 0) + num(inputs.balanceTraditionalIRA, 0);
      var roth = num(inputs.balanceRothIRA, 0);
      var hsa = num(inputs.balanceHSA, 0);

      // SS
      var includeSS = !!inputs.includeSocialSecurity;
      var ssClaimingAge = num(inputs.ssClaimingAge, 67);
      var ssMonthlyBenefit = num(inputs.ssMonthlyBenefit, 0);
      var ssAnnual = 0;
      if (includeSS && ssMonthlyBenefit > 0) {
        ssAnnual = adjustSSBenefit(ssMonthlyBenefit, ssClaimingAge) * 12;
      }

      // Barista income
      var partTimeIncome = num(inputs.partTimeIncome, 0);

      // Housing
      var monthlyHousingCost = num(inputs.monthlyHousingCost, 0);
      var housingType = inputs.housingType || 'rent';
      var mortgagePayoffAge = num(inputs.mortgagePayoffAge, 55);
      var postMortgageRatio = num(inputs.postMortgageRatio, 0.30);

      // Dependents
      var dependentCount = num(inputs.dependentCount, 0);
      var dependentMonthlyCost = num(inputs.dependentMonthlyCost, 500);
      var dependentDropoffAge = num(inputs.dependentDropoffAge, 22);

      for (var age = retirementAge; age <= lifeExpectancy; age++) {
        var yearOffset = age - currentAge;
        var yearsRetired = age - retirementAge;

        // Calculate total expenses for this year
        var phase = this.getSpendingPhase(age, inputs);
        var phaseMult = phase ? phase.multiplier : 1.0;
        var yearExpenses = baseExpenses * fireTypeMult * phaseMult;

        // Dependent costs
        var depCosts = 0;
        if (dependentCount > 0 && dependentDropoffAge >= currentAge && age < dependentDropoffAge) {
          depCosts = dependentCount * dependentMonthlyCost * 12;
        }

        // Housing
        var housingCost = monthlyHousingCost * 12;
        if (housingType === 'own' && age >= mortgagePayoffAge) {
          housingCost = monthlyHousingCost * 12 * postMortgageRatio;
        }

        var totalExpenses = yearExpenses + depCosts + housingCost;

        // Non-portfolio income
        var ssIncome = 0;
        if (includeSS && age >= ssClaimingAge) {
          ssIncome = ssAnnual;
        }

        var baristaIncome = 0;
        if (fireType === 'barista' && partTimeIncome > 0 && yearsRetired < BARISTA_INCOME_DURATION) {
          baristaIncome = partTimeIncome;
        }

        var totalNonPortfolioIncome = ssIncome + baristaIncome;
        var totalNeeded = Math.max(0, totalExpenses - totalNonPortfolioIncome);

        // Build sources array
        var sources = [];
        var remaining = totalNeeded;

        // Record non-portfolio income sources
        if (ssIncome > 0) {
          sources.push({ source: 'social_security', amount: Math.round(ssIncome) });
        }
        if (baristaIncome > 0) {
          sources.push({ source: 'barista', amount: Math.round(baristaIncome) });
        }

        // 1. Taxable first
        if (remaining > 0 && taxable > 0) {
          var draw = Math.min(remaining, taxable);
          taxable -= draw;
          remaining -= draw;
          sources.push({ source: 'taxable', amount: Math.round(draw) });
        }

        // 2. Traditional (with implied Roth conversions happening in parallel)
        if (remaining > 0 && traditional > 0) {
          var draw2 = Math.min(remaining, traditional);
          traditional -= draw2;
          remaining -= draw2;
          sources.push({ source: 'traditional', amount: Math.round(draw2) });
        }

        // 3. Roth
        if (remaining > 0 && roth > 0) {
          var draw3 = Math.min(remaining, roth);
          roth -= draw3;
          remaining -= draw3;
          sources.push({ source: 'roth', amount: Math.round(draw3) });
        }

        // 4. HSA (last resort for non-medical, or used for medical expenses)
        if (remaining > 0 && hsa > 0) {
          var draw4 = Math.min(remaining, hsa);
          hsa -= draw4;
          remaining -= draw4;
          sources.push({ source: 'hsa', amount: Math.round(draw4) });
        }

        // Calculate taxes for the year
        var taxableIncome = 0;
        // SS taxability: up to 85% of SS is taxable
        if (ssIncome > 0) {
          taxableIncome += ssIncome * 0.85;
        }
        // Barista income is fully taxable
        taxableIncome += baristaIncome;
        // Traditional withdrawals are fully taxable
        for (var s = 0; s < sources.length; s++) {
          if (sources[s].source === 'traditional') {
            taxableIncome += sources[s].amount;
          }
          // Taxable account: only gains portion taxable (rough estimate: 50% is gains)
          if (sources[s].source === 'taxable') {
            taxableIncome += sources[s].amount * 0.5;
          }
        }

        var agi = taxableIncome;
        var taxableAfterDeduction = Math.max(0, agi - stdDeduction);
        var federalTax = calculateFederalTax(taxableAfterDeduction);
        var marginalBracket = findMarginalBracket(taxableAfterDeduction);

        // Grow remaining balances
        taxable = Math.max(0, taxable * (1 + realReturn));
        traditional = Math.max(0, traditional * (1 + realReturn));
        roth = Math.max(0, roth * (1 + realReturn));
        // HSA grows tax-free
        hsa = Math.max(0, hsa * (1 + realReturn));

        results.push({
          age: age,
          year: yearOffset,
          totalNeeded: Math.round(totalNeeded),
          sources: sources,
          taxableIncome: Math.round(agi),
          taxBracket: marginalBracket,
          taxesPaid: Math.round(federalTax),
          accountBalances: {
            taxable: Math.round(taxable),
            traditional: Math.round(traditional),
            roth: Math.round(roth),
            hsa: Math.round(hsa)
          }
        });
      }

      return results;
    },

    // =========================================================================
    // calculateAll
    // =========================================================================

    /**
     * Calculate a complete results summary from inputs.
     * This is the main entry point for the Retirement Builder — computes all
     * projections, simulations, and strategies in a single call.
     *
     * @param {object} inputs - From RetirementStore.getAll()
     * @param {object} [locationData] - Entry from col-index.json (optional)
     * @returns {object} Complete results containing:
     *   fireNumber {number}           - COL and type-adjusted FIRE number
     *   yearsToFIRE {number}          - Years until FIRE is reached
     *   targetRetirementAge {number}  - Computed retirement age
     *   monthlyWithdrawal {number}    - Expected monthly withdrawal
     *   annualWithdrawal {number}     - Expected annual withdrawal
     *   savingsRate {number}          - Current savings rate (0-1)
     *   successRate {number}          - Monte Carlo success rate (0-1)
     *   totalInvested {number}        - Current total invested assets
     *   coastFIRENumber {number}      - Coast FIRE present-value number
     *   projection {Array}            - Year-by-year portfolio projection
     *   monteCarlo {object}           - Full Monte Carlo results
     *   fireType {string}             - Active FIRE type
     */
    calculateAll: function (inputs, locationData) {
      var fireNumber = this.calculateFIRENumber(inputs, locationData);
      var yearsToFIRE = this.calculateYearsToFIRE(inputs, locationData);
      var monthlyWithdrawal = this.calculateMonthlyWithdrawal(inputs, locationData);
      var projection = this.projectPortfolio(inputs, locationData);
      var monteCarlo = this.runMonteCarloSimulation(inputs, locationData, 1000);
      var coastFIRE = this.calculateCoastFIRE(inputs, locationData);

      var totalInvested = this.calculateTotalInvested(inputs);
      var annualSavings = num(inputs.monthlySavings, 0) * 12;
      var annualIncome = num(inputs.annualIncome, 0);
      var savingsRate = annualIncome > 0 ? annualSavings / annualIncome : 0;

      return {
        fireNumber: fireNumber,
        yearsToFIRE: yearsToFIRE,
        targetRetirementAge: num(inputs.currentAge, 30) + yearsToFIRE,
        monthlyWithdrawal: monthlyWithdrawal,
        annualWithdrawal: monthlyWithdrawal * 12,
        savingsRate: savingsRate,
        successRate: monteCarlo.successRate,
        totalInvested: totalInvested,
        coastFIRENumber: coastFIRE,
        projection: projection,
        monteCarlo: monteCarlo,
        fireType: inputs.fireType || 'regular'
      };
    }

  };

})();
