import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'

export interface FkTheme {
  colorPrimary: string
  colorSurface: string
  colorBorder: string
  colorText: string
  colorMuted: string
  colorDanger: string
  /** Notices and rating stars; a theme written before them keeps the default. */
  colorWarning?: string
  colorSuccess?: string
  radius: number
  spacing: number
}

export const fkLightTheme: FkTheme = {
  colorPrimary: '#2b7a81',
  colorSurface: '#ffffff',
  colorBorder: '#d5dde2',
  colorText: '#1c2b33',
  colorMuted: '#64748b',
  colorDanger: '#dc2626',
  colorWarning: '#b45309',
  colorSuccess: '#15803d',
  radius: 8,
  spacing: 8,
}

export const fkDarkTheme: FkTheme = {
  colorPrimary: '#4fb8b2',
  colorSurface: '#111c24',
  colorBorder: '#2d3f4b',
  colorText: '#e2ecf2',
  colorMuted: '#8fa4b0',
  colorDanger: '#f87171',
  colorWarning: '#fbbf24',
  colorSuccess: '#4ade80',
  radius: 8,
  spacing: 8,
}

export const warningColor = (theme: FkTheme): string => theme.colorWarning ?? fkLightTheme.colorWarning!
export const successColor = (theme: FkTheme): string => theme.colorSuccess ?? fkLightTheme.colorSuccess!

const ThemeContext = createContext<FkTheme>(fkLightTheme)

export function FkThemeProvider(props: {
  theme?: FkTheme | 'light' | 'dark'
  children: ReactNode
}) {
  const value =
    props.theme === 'dark'
      ? fkDarkTheme
      : props.theme === 'light' || props.theme === undefined
        ? fkLightTheme
        : props.theme

  return <ThemeContext.Provider value={value}>{props.children}</ThemeContext.Provider>
}

export function useFkTheme(): FkTheme {
  return useContext(ThemeContext)
}
