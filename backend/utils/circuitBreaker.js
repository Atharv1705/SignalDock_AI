/**
 * Circuit Breaker Pattern Implementation
 * Protects system from repeated failing calls to unreliable services
 */

const { info, error: logError } = require('./logger');

class CircuitBreaker {
  constructor(options = {}) {
    this.name = options.name || 'unknown';
    this.timeout = options.timeout || 30000;
    this.errorThresholdPercentage = options.errorThresholdPercentage || 50;
    this.resetTimeout = options.resetTimeout || 60000;
    this.volumeThreshold = options.volumeThreshold || 5;

    this.state = 'CLOSED'; // CLOSED, OPEN, HALF_OPEN
    this.successCount = 0;
    this.failureCount = 0;
    this.lastFailureTime = null;
    this.failures = [];
  }

  async execute(fn) {
    if (this.state === 'OPEN') {
      if (Date.now() - this.lastFailureTime > this.resetTimeout) {
        this.state = 'HALF_OPEN';
        info(`Circuit breaker transitioning to HALF_OPEN`, { name: this.name });
      } else {
        throw new Error(`Circuit breaker ${this.name} is OPEN - service unavailable`);
      }
    }

    try {
      let timeoutHandle;
      const timeoutPromise = new Promise((_, reject) => {
        timeoutHandle = setTimeout(() => {
          reject(new Error('Timeout'));
        }, this.timeout);
      });

      const result = await Promise.race([
        fn(),
        timeoutPromise,
      ]);

      clearTimeout(timeoutHandle);
      this.recordSuccess();
      return result;
    } catch (error) {
      this.recordFailure(error);
      throw error;
    }
  }

  recordSuccess() {
    this.successCount += 1;
    this.failureCount = 0;

    if (this.state === 'HALF_OPEN') {
      this.state = 'CLOSED';
      info(`Circuit breaker transitioned to CLOSED`, { name: this.name });
    }
  }

  recordFailure(error) {
    this.failureCount += 1;
    this.failures.push({ timestamp: Date.now(), error: error.message });
    const hourAgo = Date.now() - 3600000;
    this.failures = this.failures.filter((f) => f.timestamp > hourAgo);

    this.lastFailureTime = Date.now();

    if (this.state === 'CLOSED' && this.failureCount >= this.volumeThreshold) {
      const failureRate = (this.failures.length / (this.successCount + this.failures.length)) * 100;
      if (failureRate >= this.errorThresholdPercentage) {
        this.state = 'OPEN';
        logError('Circuit breaker opened', {
          name: this.name,
          failureRate: Math.round(failureRate),
        });
      }
    } else if (this.state === 'HALF_OPEN') {
      this.state = 'OPEN';
      logError('Circuit breaker half-open failed', { name: this.name });
    }
  }

  getStatus() {
    return {
      name: this.name,
      state: this.state,
      successCount: this.successCount,
      failureCount: this.failureCount,
      lastFailureTime: this.lastFailureTime,
      recentFailures: this.failures.length,
    };
  }

  reset() {
    this.state = 'CLOSED';
    this.successCount = 0;
    this.failureCount = 0;
    this.failures = [];
    info(`Circuit breaker manually reset`, { name: this.name });
  }
}

/**
 * Factory for creating circuit breakers
 */
const circuitBreakers = new Map();

function getCircuitBreaker(name, options = {}) {
  if (!circuitBreakers.has(name)) {
    circuitBreakers.set(name, new CircuitBreaker({ ...options, name }));
  }
  return circuitBreakers.get(name);
}

function getAllCircuitBreakerStatus() {
  return Array.from(circuitBreakers.values()).map((cb) => cb.getStatus());
}

module.exports = {
  CircuitBreaker,
  getCircuitBreaker,
  getAllCircuitBreakerStatus,
};
