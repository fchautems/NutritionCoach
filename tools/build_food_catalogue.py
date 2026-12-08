"""Read the official OSAV v7.1 workbook and generate the embedded food catalogue."""
import collections, json, re, sys, openpyxl
from pathlib import Path

groups = {
    'Plats':'plats', 'Légumes':'legumes', 'Fruits':'fruits', 'Lait et produits laitiers':'laitiers',
    'Produits céréaliers, légumineuses et pommes de terre':'feculents',
    'Pains, flocons et céréales pour le petit-déjeuner':'feculents',
    'Viande et abats':'proteines', 'Produits carnés et charcuterie':'proteines', 'Poisson':'proteines',
    "Aliments protéiques végétaux et substituts de produits d'origine animale":'proteines',
    'Œufs':'proteines', 'Noix, graines et produits oléagineux':'proteines',
    'Graisses et huiles':'sauces', 'Sucreries':'desserts',
    'Boissons sans alcool':'boissons', 'Boissons alcoolisées':'boissons', 'Divers':'autres',
    'Snacks salés':'autres', 'Denrées alimentaires spéciales':'autres'
}
nutrients=['energie, kilocalories (kcal)','proteines (g)','glucides, disponibles (g)',
    'lipides, totaux (g)','fibres alimentaires (g)','sucres (g)','acides gras, satures (g)','sel (nacl) (g)']
import unicodedata
def plain(s):
    return ''.join(c for c in unicodedata.normalize('NFD',s.lower()) if not unicodedata.combining(c))
w=openpyxl.load_workbook(sys.argv[1],read_only=True,data_only=True)
data={}
for s in list(w)[:2]:
    r=s.values
    title=next(r)[0]
    assert 'V 7.1' in title
    next(r)
    header=[plain(x) if isinstance(x,str) else '' for x in next(r)]
    columns=[header.index(k) for k in nutrients]
    for row in r:
        ident, _, _, name, synonyms, category, _, unit=row[:8]
        if isinstance(ident,int) and isinstance(name,str) and unit=='par 100 g de portion comestible':
            assert ident not in data
            family, _, subcat=category.partition('/')
            group=groups[family]
            if subcat=='Légumineuses': group='proteines'
            if family=='Divers' and 'sauce' in subcat.lower(): group='sauces'
            values=[row[i] if isinstance(row[i],(int,float)) and row[i]>=0 else None for i in columns]
            data[ident]=[ident,name,synonyms or '',group,*values]
assert len(data)==1246,len(data)
assert data[1066][4]==117 and data[14293][4]==86
out='[\n'+',\n'.join(json.dumps(row,ensure_ascii=False,separators=(',',':')) for row in data.values())+'\n]'
out=out.replace('<','\\u003c')
Path(sys.argv[2]).write_text(out,encoding='utf-8')
