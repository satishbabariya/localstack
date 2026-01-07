package manager

import (
	"sync"

	"github.com/localstack/localstack/internal/provider"
)

type Manager struct {
	mu        sync.RWMutex
	providers map[string]provider.Provider
}

func New() *Manager {
	return &Manager{
		providers: make(map[string]provider.Provider),
	}
}

func (m *Manager) Register(p provider.Provider) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.providers[p.Name()] = p
}

func (m *Manager) Get(name string) provider.Provider {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.providers[name]
}

func (m *Manager) All() []provider.Provider {
	m.mu.RLock()
	defer m.mu.RUnlock()
	providers := make([]provider.Provider, 0, len(m.providers))
	for _, p := range m.providers {
		providers = append(providers, p)
	}
	return providers
}
