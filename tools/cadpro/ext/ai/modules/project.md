### file · proj · tree — save, projects and the tree by text (owner: 저장·프로젝트·트리 thread, V233.130; 대표님 12/25 "파일 저장·프로젝트·트리 구조도 커맨드로, 화면을 보지 말고")
Do not take screenshots or open dialogs for saving, opening or reading the tree — use these commands; every answer is text.
Files go to the **work folder** (`workdir`) and the current folder inside it (`proj cd`). No save/open dialog appears.
```
file                         # JSON: folder, cwd, active doc, open docs, save state of each doc (new|modified|saved)
file list [sub] [ext:stp]    # folders + model files with size and date (all = every file)
file save [name] [pack]      # .Part_SW / .Product_SW into the folder (Product: parts as separate linked files; pack = one file). Same place next time
file saveas bracket.stp      # also .stpz .stl .3mf .Part_SW .Product_SW (Product STEP/STL/3MF = visible components)
file open bracket            # extension optional; a Product also takes the part files next to it
file insert a.stp b.stl      # Existing Component (Product)
file read notes.txt [page:2] # text file in the folder
file docs | switch 2 | close [name|all] [force]   # close refuses unsaved work unless force
file mkdir sub | copy a b | rename a b [force]
proj new bracket [part]      # sub-folder bracket/ + project.json + new Product saved as bracket.Product_SW, cwd = bracket/
proj list | open bracket | cd ..|/|sub | save [pack] | close [force] | files [depth] | info
tree [ids] [depth:2]         # indented: name  <kind>  (hidden) (in work), ids = #number
tree json | find Pad | info Part2.1
tree rename Part2.1 base     # component = instance name; feature/body/set = its name (users of the name follow); undo restores
tree hide A B | tree show A | tree show all
tree move Part2.1 into Component.1   # into a group (product/root = top)
tree up|down|top|bottom <component or body>
tree copy Part2.1 [into Component.1] # new instance on the same spot (then asm move)
tree group Frame [product] Part2.1 Part3.1   # new Component (or Product) group, optional members
tree delete A B              # undo restores
```
Korean aliases: `파일` `프로젝트` `트리`. Report saved files with the full path the command prints. If `file` says mode `none`, ask the user to set the work folder first (Tools > Work Folder...).
