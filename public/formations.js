// Quick starts reserve no empty seats. Joining commanders take a bot's
// place before launch, starting on the host's side if there is a vacancy.
export const landPresets = {'2v2':[2,2],'3v3':[3,3],'4v4':[4,4],'1v3':[1,3],'1v8':[1,8]}

// Per starting detachment, excluding the harvester. Shared by setup, LAN and simulation.
export const openingLevels={
  low:    {label:'少',funds:3000, army:3, ships:2},
  medium: {label:'中',funds:6000, army:6, ships:4},
  high:   {label:'多',funds:12000,army:12,ships:6}
}
export const validOpeningLevel=value=>typeof value==='string'&&Object.hasOwn(openingLevels,value)
