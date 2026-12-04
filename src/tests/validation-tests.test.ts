/**
 * Validation Schema Tests for Pingoryx
 * 
 * Tests that Zod schemas correctly validate/reject data
 * per the database constraints and business rules.
 */

import { describe, it, expect } from 'vitest';
import {
  insertApiMonitorSchema,
  insertOrganizationSchema,
  insertUserProfileSchema,
  insertIncidentSchema,
  insertNotificationPreferencesSchema,
  insertWorkspaceMembershipSchema,
  organizationFiltersSchema,
  monitorFiltersSchema,
  incidentFiltersSchema,
  defaultInsertUserProfile,
  defaultInsertApiMonitor,
  defaultInsertIncident,
  defaultInsertNotificationPreferences,
} from '../validation/schemas';

// Valid UUID v4 strings for testing
const validOrgUuid = '123e4567-e89b-12d3-a456-426614174000';
const validMonitorUuid = '123e4567-e89b-12d3-a456-426614174001';
const validUserUuid = '123e4567-e89b-12d3-a456-426614174002';

describe('Pingoryx Zod Validation Schemas', () => {
  describe('API Monitor schemas', () => {
    it('should accept valid API monitor data with defaults', () => {
      const result = insertApiMonitorSchema.safeParse({
        name: 'Example API',
        url: 'https://api.example.com/health',
        organization_id: validOrgUuid,
      });
      expect(result.success).toBe(true);
    });

    it('should reject invalid URL', () => {
      const result = insertApiMonitorSchema.safeParse({
        name: 'Example API',
        url: 'not-a-url',
        organization_id: validOrgUuid,
      });
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should reject invalid HTTP method', () => {
      const result = insertApiMonitorSchema.safeParse({
        name: 'Example API',
        url: 'https://api.example.com/health',
        organization_id: validOrgUuid,
        method: 'INVALID',
      });
      expect(result.success).toBe(false);
    });

    it('should reject expected_status_code out of range', () => {
      const result = insertApiMonitorSchema.safeParse({
        name: 'Example API',
        url: 'https://api.example.com/health',
        organization_id: validOrgUuid,
        expected_status_code: 99,
      });
      expect(result.success).toBe(false);

      const result2 = insertApiMonitorSchema.safeParse({
        name: 'Example API',
        url: 'https://api.example.com/health',
        organization_id: validOrgUuid,
        expected_status_code: 600,
      });
      expect(result2.success).toBe(false);
    });

    it('should reject negative timeout', () => {
      const result = insertApiMonitorSchema.safeParse({
        name: 'Example API',
        url: 'https://api.example.com/health',
        organization_id: validOrgUuid,
        timeout_seconds: -5,
      });
      expect(result.success).toBe(false);
    });

    it('should reject zero check_interval', () => {
      const result = insertApiMonitorSchema.safeParse({
        name: 'Example API',
        url: 'https://api.example.com/health',
        organization_id: validOrgUuid,
        check_interval: 0,
      });
      expect(result.success).toBe(false);
    });

    it('should work with only required fields', () => {
      const result = insertApiMonitorSchema.safeParse({
        name: 'Test',
        url: 'https://example.com',
        organization_id: validOrgUuid,
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Organization schemas', () => {
    it('should accept valid organization data', () => {
      const result = insertOrganizationSchema.safeParse({
        name: 'Test Org',
        slug: 'test-org',
      });
      expect(result.success).toBe(true);
    });

    it('should reject empty name', () => {
      const result = insertOrganizationSchema.safeParse({
        name: '',
        slug: 'test-org',
      });
      expect(result.success).toBe(false);
    });

    it('should reject empty slug', () => {
      const result = insertOrganizationSchema.safeParse({
        name: 'Test Org',
        slug: '',
      });
      expect(result.success).toBe(false);
    });

    it('should reject invalid status', () => {
      const result = insertOrganizationSchema.safeParse({
        name: 'Test Org',
        slug: 'test-org',
        status: 'invalid_status',
      });
      expect(result.success).toBe(false);
    });

    it('should accept valid organization with defaults', () => {
      const result = insertOrganizationSchema.safeParse({
        name: 'Test Org',
        slug: 'test-org',
      });
      expect(result.success).toBe(true);
      expect(result.data.status).toBe('active');
    });
  });

  describe('User profile schemas', () => {
    it('should accept valid user profile data with defaults', () => {
      const result = insertUserProfileSchema.safeParse({
        email: 'test@example.com',
      });
      expect(result.success).toBe(true);
      expect(result.data.role).toBe('member');
    });

    it('should reject invalid email', () => {
      const result = insertUserProfileSchema.safeParse({
        email: 'not-an-email',
      });
      expect(result.success).toBe(false);
    });

    it('should accept user profile with full name', () => {
      const result = insertUserProfileSchema.safeParse({
        email: 'test@example.com',
        full_name: 'Test User',
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Incident schemas', () => {
    it('should accept valid incident data with defaults', () => {
      const result = insertIncidentSchema.safeParse({
        monitor_id: validMonitorUuid,
        organization_id: validOrgUuid,
        title: 'API is down',
      });
      expect(result.success).toBe(true);
      expect(result.data.severity).toBe('medium');
      expect(result.data.status).toBe('open');
    });

    it('should reject empty title', () => {
      const result = insertIncidentSchema.safeParse({
        monitor_id: validMonitorUuid,
        organization_id: validOrgUuid,
        title: '',
      });
      expect(result.success).toBe(false);
    });

    it('should reject invalid severity', () => {
      const result = insertIncidentSchema.safeParse({
        monitor_id: validMonitorUuid,
        organization_id: validOrgUuid,
        title: 'Test',
        severity: 'invalid',
      });
      expect(result.success).toBe(false);
    });

    it('should reject invalid status', () => {
      const result = insertIncidentSchema.safeParse({
        monitor_id: validMonitorUuid,
        organization_id: validOrgUuid,
        title: 'Test',
        status: 'invalid_status',
      });
      expect(result.success).toBe(false);
    });

    it('should accept incident with custom severity and status', () => {
      const result = insertIncidentSchema.safeParse({
        monitor_id: validMonitorUuid,
        organization_id: validOrgUuid,
        title: 'Critical API failure',
        severity: 'high',
        status: 'acknowledged',
      });
      expect(result.success).toBe(true);
      expect(result.data.severity).toBe('high');
      expect(result.data.status).toBe('acknowledged');
    });
  });

  describe('Notification preferences schemas', () => {
    it('should accept valid notification preferences with defaults', () => {
      const result = insertNotificationPreferencesSchema.safeParse({
        user_id: validUserUuid,
      });
      expect(result.success).toBe(true);
      expect(result.data.email_notifications).toBe(true);
      expect(result.data.sms_notifications).toBe(false);
      expect(result.data.check_notifications).toBe(true);
      expect(Array.isArray(result.data.incident_severity_levels)).toBe(true);
      expect(result.data.incident_severity_levels.length).toBe(4);
    });

    it('should reject invalid severity level', () => {
      const result = insertNotificationPreferencesSchema.safeParse({
        user_id: validUserUuid,
        incident_severity_levels: ['low', 'invalid'],
      });
      expect(result.success).toBe(false);
    });

    it('should accept custom severity levels', () => {
      const result = insertNotificationPreferencesSchema.safeParse({
        user_id: validUserUuid,
        incident_severity_levels: ['high', 'critical'],
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Workspace membership schemas', () => {
    it('should accept valid workspace membership data', () => {
      const result = insertWorkspaceMembershipSchema.safeParse({
        user_id: validUserUuid,
        organization_id: validOrgUuid,
        role: 'member',
        status: 'active',
      });
      expect(result.success).toBe(true);
    });

    it('should accept workspace membership with minimal fields', () => {
      const result = insertWorkspaceMembershipSchema.safeParse({
        user_id: validUserUuid,
        organization_id: validOrgUuid,
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Filter schemas', () => {
    it('should accept valid organization filters', () => {
      const result = organizationFiltersSchema.safeParse({ status: 'active' });
      expect(result.success).toBe(true);
    });

    it('should accept empty filters', () => {
      const result = organizationFiltersSchema.safeParse({});
      expect(result.success).toBe(true);
    });

    it('should accept valid monitor filters', () => {
      const result = monitorFiltersSchema.safeParse({ is_active: true });
      expect(result.success).toBe(true);
    });

    it('should accept valid incident filters', () => {
      const result = incidentFiltersSchema.safeParse({ severity: 'high' });
      expect(result.success).toBe(true);
    });

    it('should accept incident filters with multiple criteria', () => {
      const result = incidentFiltersSchema.safeParse({ severity: 'critical', status: 'open' });
      expect(result.success).toBe(true);
    });
  });

  describe('Default values', () => {
    it('should have correct default insert user profile', () => {
      expect(defaultInsertUserProfile.role).toBe('member');
    });

    it('should have correct default insert api monitor', () => {
      expect(defaultInsertApiMonitor.method).toBe('GET');
      expect(defaultInsertApiMonitor.timeout_seconds).toBe(30);
      expect(defaultInsertApiMonitor.is_active).toBe(true);
    });

    it('should have correct default insert incident', () => {
      expect(defaultInsertIncident.severity).toBe('medium');
      expect(defaultInsertIncident.status).toBe('open');
    });

    it('should have correct default insert notification preferences', () => {
      expect(defaultInsertNotificationPreferences.email_notifications).toBe(true);
      expect(defaultInsertNotificationPreferences.sms_notifications).toBe(false);
      expect(defaultInsertNotificationPreferences.check_notifications).toBe(true);
      expect(defaultInsertNotificationPreferences.incident_severity_levels.length).toBe(4);
    });
  });
});