import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date) {
  const d = new Date(date);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(date: string | Date) {
  const now = new Date();
  const d = new Date(date);
  const diffMs = now.getTime() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(date);
}

export function parseConfidence(confidence: string | number): number {
  if (typeof confidence === 'number') return confidence;
  const parsed = parseInt(confidence, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function getSeverityColor(level: string) {
  switch (level?.toLowerCase()) {
    case 'critical':
      return 'text-red-500 bg-red-500/10';
    case 'error':
      return 'text-orange-500 bg-orange-500/10';
    case 'warning':
      return 'text-yellow-500 bg-yellow-500/10';
    case 'info':
      return 'text-blue-500 bg-blue-500/10';
    default:
      return 'text-gray-500 bg-gray-500/10';
  }
}

export function getServiceIcon(service: string) {
  const icons: Record<string, string> = {
    'api-gateway':               'API',
    'database':                  'DB',
    'cache-service':             'CH',
    'auth-service':              'AU',
    'ssh-server':                'SSH',
    'worker-service':            'WK',
    'kubernetes':                'K8',
    'hdfs':                      'HF',
    'HDFS':                      'HF',
    'apache-spark':              'SP',
    'hadoop':                    'HD',
    'zookeeper':                 'ZK',
    'openstack':                 'OS',
    'apache-httpd':              'AP',
    'proxy-service':             'PX',
    'windows-system':            'WIN',
    'linux-kernel':              'LNX',
    'android-system':            'AND',
    'macos-system':              'MAC',
    'health-app':                'HL',
    'hpc-cluster':               'HPC',
    'thunderbird-supercomputer': 'TB',
    'unknown':                   'NA',
  };

  return icons[service] || service.slice(0, 3).toUpperCase();
}
