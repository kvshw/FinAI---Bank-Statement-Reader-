# Security Policy

## Supported Versions

We provide security updates for the latest version of FinAI.

## Reporting a Vulnerability

If you discover a security vulnerability, please email: security@finai.com

**Do NOT** open a public GitHub issue.

## Security Measures

### Authentication
- Supabase Auth with JWT tokens
- Password hashing (bcrypt)
- Session management
- Email verification required

### Authorization
- Row Level Security (RLS) in Supabase
- User-scoped data access
- API endpoints verify user ownership

### Data Protection
- Encryption at rest (Supabase)
- Encryption in transit (TLS)
- No logging of sensitive data
- PII minimization

### API Security
- JWT token verification
- CORS restrictions
- Rate limiting (TODO: implement)
- Input validation (Pydantic/Zod)

### File Security
- File type validation
- Size limits
- Virus scanning (TODO: implement)
- Secure storage bucket

## Best Practices

### For Users
- Use strong passwords
- Enable 2FA (when available)
- Don't share account credentials
- Review transaction data regularly

### For Developers
- Never commit secrets
- Use environment variables
- Keep dependencies updated
- Follow secure coding practices

## Incident Response

1. **Detection**: Monitor logs and alerts
2. **Containment**: Isolate affected systems
3. **Investigation**: Determine scope
4. **Remediation**: Fix vulnerability
5. **Notification**: Inform affected users (if required)
6. **Post-mortem**: Document lessons learned

## Compliance

- **GDPR**: EU data protection compliance
- **SOC 2**: Working towards certification
- **ISO 27001**: Future goal

## Updates

Security updates are released:
- **Critical**: Within 24 hours
- **High**: Within 7 days
- **Medium**: Within 30 days
- **Low**: Next release cycle

